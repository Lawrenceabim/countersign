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
