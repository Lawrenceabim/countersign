import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AuditEvent, actorName, describe as words } from "../api/audit";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";

const ADA = { name: "Ada", email: "ada@example.com" };
const BEN = { name: "Ben", email: "ben@example.com" };
const event = (over: Partial<AuditEvent>): AuditEvent => ({
  id: "e1",
  created_at: "2026-12-31T10:00:00Z",
  event: "account.signed_in",
  actor: ADA,
  person: null,
  record_id: "r1",
  changes: {},
  request_id: "q1",
  ...over,
});
const signedIn = (...allowed_actions: string[]): Record<string, Answer> => ({
  "GET session": [200, { user: { id: "u1", ...ADA } }],
  "GET organisations": [200, [{ id: "o1", name: "Northwind", roles: ["admin"], allowed_actions }]],
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("an entry in words", () => {
  it.each<[string, Partial<AuditEvent>]>([
    [
      "Ada changed Ben’s roles from Reviewer to Contributor, Approver",
      {
        event: "member.roles_changed",
        person: BEN,
        changes: { roles: [["reviewer"], ["contributor", "approver"]] },
      },
    ],
    [
      "Ada invited ben@example.com as Auditor",
      {
        event: "invitation.created",
        changes: { email: [null, BEN.email], roles: [null, ["auditor"]] },
      },
    ],
    [
      "Ada replaced the invitation for ben@example.com, now as Auditor",
      {
        event: "invitation.created",
        changes: { email: [BEN.email, BEN.email], roles: [["reviewer"], ["auditor"]] },
      },
    ],
    [
      "Countersign’s operator created the organisation Northwind",
      { event: "organisation.created", actor: null, changes: { name: [null, "Northwind"] } },
    ],
    [
      "Ben joined as Administrator",
      { event: "member.joined", actor: null, person: BEN, changes: { roles: [null, ["admin"]] } },
    ],
    [
      "Ada wrote in the assessment of Scout: human control, known limits",
      {
        event: "review.assessed",
        changes: { name: ["Scout", "Scout"], parts: [null, ["oversight", "limits"]] },
      },
    ],
    [
      "Ada changed a risk of Scout from minor to severe",
      {
        event: "review.risk_changed",
        changes: { name: ["Scout", "Scout"], severity: ["minor", "severe"] },
      },
    ],
    [
      "Ada sent Scout for review, as described in version 2",
      { event: "review.submitted", changes: { name: ["Scout", "Scout"], version: [null, 2] } },
    ],
    [
      "Ada changed Scout: the name from CV tool to Scout, and the stage from “Idea” to “In use”",
      {
        event: "system.changed",
        changes: { name: ["CV tool", "Scout"], stage: ["idea", "in_use"] },
      },
    ],
    [
      "Ada made Ben the owner of Scout",
      {
        event: "system.owner_changed",
        changes: { name: ["Scout", "Scout"], owner: [null, "Ben"] },
      },
    ],
    [
      "Ada saved version 3 of Scout. Changed: vendor, data it uses",
      {
        event: "system.described",
        changes: {
          name: ["Scout", "Scout"],
          version: [2, 3],
          parts: [null, ["vendor", "data_used"]],
        },
      },
    ],
    ["Ada something.new", { event: "something.new" }],
  ])("%s", (sentence, over) => {
    expect(`${actorName(event(over))} ${words(event(over))}`).toBe(sentence);
  });
});

describe("AuditLogPage", () => {
  it("adds older entries below the ones that are there", async () => {
    api({
      ...signedIn("view", "read_audit_log"),
      "GET organisations/o1/audit-events": [200, { events: [event({})], has_older: true }],
      "GET organisations/o1/audit-events?before=e1": [
        200,
        {
          events: [
            event({ id: "e0", event: "account.password_changed", created_at: "2026-12-29T10:00Z" }),
          ],
          has_older: false,
        },
      ],
    });
    show("/organisations/o1/audit-log");
    const more = await screen.findByRole("button", { name: "Show older entries" });
    await expectAccessible();
    fireEvent.click(more);
    await screen.findByText(/changed their password/);
    screen.getByText(/signed in/);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Show older entries" })).toBeNull();
  });

  it("explains a missing right and doesn't ask for the log", async () => {
    api(signedIn("view"));
    show("/organisations/o1/audit-log");
    await screen.findByText(/Your role doesn’t include the audit log/);
    expect(screen.queryByRole("link", { name: "Audit log" })).toBeNull();
  });
});

describe("searching", () => {
  const asked = (fetch: ReturnType<typeof api>) =>
    fetch.mock.calls
      .map(([address]) => new URL(String(address), "http://x"))
      .filter((url) => url.pathname.endsWith("/audit-events"))
      .map((url) => Object.fromEntries(url.searchParams));

  it("asks the API with the words, the kind and whole days", async () => {
    const page = { events: [event({ id: "e9" })], has_older: true };
    const fetch = api({
      ...signedIn("view", "read_audit_log"),
      "GET organisations/o1/audit-events": [200, page],
    });
    show("/organisations/o1/audit-log");
    fireEvent.change(await screen.findByRole("searchbox", { name: "Search" }), {
      target: { value: " approved chat " },
    });
    fireEvent.change(screen.getByLabelText("About"), { target: { value: "review" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2027-01-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2027-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByText("The newest 1 entries that match");
    await expectAccessible();
    const midnight = new Date("2027-01-01T00:00");
    const next = new Date("2027-01-02T00:00");
    const search = {
      q: "approved chat",
      kind: "review",
      since: midnight.toISOString(),
      until: next.toISOString(),
    };
    fireEvent.click(screen.getByRole("button", { name: "Show older entries" }));
    await vi.waitFor(() => expect(asked(fetch)).toHaveLength(3));
    expect(asked(fetch)).toEqual([{}, search, { ...search, before: "e9" }]);
  });

  it("says so when nothing matches, and starts again", async () => {
    const answers: Record<string, Answer> = {
      ...signedIn("view", "read_audit_log"),
      "GET organisations/o1/audit-events": [200, { events: [], has_older: false }],
    };
    api(answers);
    show("/organisations/o1/audit-log");
    const box = await screen.findByRole("searchbox", { name: "Search" });
    fireEvent.change(box, { target: { value: "zebra" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByText(/No entry matches/);
    answers["GET organisations/o1/audit-events"] = [200, { events: [event({})], has_older: false }];
    api(answers);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await screen.findByText("signed in");
    expect(box).toHaveProperty("value", "");
    expect(screen.queryByText(/match/)).toBeNull();
  });
});
