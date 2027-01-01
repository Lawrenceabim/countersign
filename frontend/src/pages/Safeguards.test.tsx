import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { describe as inWords } from "../api/audit";
import type { Condition, Review, Safeguard } from "../api/reviews";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";
import { attention } from "./OverviewPage";

const ONE = "organisations/o1/reviews/r1";
const PAGE = "/organisations/o1/reviews/r1";
const signedIn: Record<string, Answer> = {
  "GET session": [200, { user: { id: "u1", email: "ada@example.com", name: "Ada" } }],
  "GET organisations": [
    200,
    [{ id: "o1", name: "Northwind", roles: ["approver"], allowed_actions: ["view"] }],
  ],
  "GET organisations/o1/members": [
    200,
    [
      { id: "m1", name: "Olga", email: "", roles: [], joined_at: "" },
      { id: "m2", name: "Ben", email: "", roles: [], joined_at: "" },
    ],
  ],
};
const safeguard = (id: string, over: Partial<Safeguard> = {}): Safeguard => ({
  id,
  name: `About ${id}`,
  help: "Help.",
  helps: ["EU AI Act, Article 26(2)"],
  status: null,
  note: "",
  evidence: [],
  ...over,
});
const PLAN = { title: "Plan", url: "https://example.com/plan" };
const CONDITION: Condition = {
  id: "c1",
  review_id: "r1",
  system_name: "Scout",
  text: "Train the recruiters",
  person: "Olga",
  due: "2027-02-01",
  done_at: null,
  done_by: null,
  done_note: "",
  done_url: "",
  may_complete: true,
};
const REVIEW: Review = {
  id: "r1",
  system_id: "s1",
  system_name: "Scout",
  owner: { id: "m1", name: "Olga" },
  state: "draft",
  revision: 3,
  created_at: "2027-01-01T09:00:00Z",
  started_by: "Olga",
  description: {
    number: 1,
    created_at: "2026-12-31T10:00:00Z",
    created_by: "Olga",
    reason: "",
    purpose: "Sorts job applications.",
    vendor: "",
    model: "",
    data_used: "",
    people: "",
    regions: "",
  },
  latest_version: 1,
  need: "a",
  oversight: "b",
  limits: "c",
  informed: "d",
  risks: [],
  steps: [],
  screening: {},
  classification: null,
  safeguards: [safeguard("logs"), safeguard("people", { status: "in_place", evidence: [PLAN] })],
  conditions: [],
  decision: null,
  missing: ["safeguards"],
  moves: ["edit"],
};
const STEP: Review["steps"][number] = {
  kind: "submitted",
  created_at: "2027-01-01T10:00:00Z",
  by: "Olga",
  number: 1,
  version: 1,
  note: "",
  content: null,
};
const bodies = (fetch: ReturnType<typeof api>, method: string) =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([, init]) => JSON.parse(String(init?.body)));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("records a safeguard with its evidence", async () => {
  const fetch = api({
    ...signedIn,
    [`GET ${ONE}`]: [200, REVIEW],
    [`PUT ${ONE}/safeguards`]: [200, { ...REVIEW, missing: [] }],
  });
  show(PAGE);
  await screen.findByText("1 safeguard still to fill in");
  expect(screen.getByRole("link", { name: "Plan" })).toHaveProperty("href", PLAN.url);
  await expectAccessible();
  press("1 safeguard still to fill in");
  screen.getByRole("form", { name: "About logs" });
  type("Status", "not_needed");
  expect(screen.getByLabelText("Why it isn’t needed")).toHaveProperty("required", true);
  type("Status", "in_place");
  press("Add a link");
  press("Add a link");
  press("Remove link 1");
  type("Name of the document", "Log policy");
  type("Address", "https://example.com/logs");
  await expectAccessible();
  press("Save");
  await screen.findByText("Saved: About logs.");
  expect(bodies(fetch, "PUT")).toEqual([
    {
      based_on: 3,
      control: "logs",
      status: "in_place",
      note: "",
      evidence: [{ title: "Log policy", url: "https://example.com/logs" }],
    },
  ]);
});

it("fills in the empty safeguards on one page, each with its own answer", async () => {
  const empty = ["logs", "fairness", "vendor"].map((id) => safeguard(id));
  const before = { ...REVIEW, safeguards: [...empty, ...REVIEW.safeguards.slice(1)] };
  const answers: Record<string, Answer> = {
    ...signedIn,
    [`GET ${ONE}`]: [200, before],
    [`PATCH ${ONE}/safeguards`]: [409, { code: "outdated", detail: "Old." }],
  };
  const fetch = api(answers);
  show(PAGE);
  await screen.findByText("1 of 4 filled in");
  screen.getByRole("button", { name: "Fill in 3 on one page" });
  press("3 safeguards still to fill in");
  // The one that is filled in isn't asked again, and nothing is chosen beforehand.
  expect(screen.getAllByRole("group")).toHaveLength(3);
  expect(screen.queryAllByRole("radio", { checked: true })).toEqual([]);
  press("Save");
  await screen.findByText("Choose a status for at least one safeguard.");
  const choose = (name: string, status: string) =>
    fireEvent.click(
      within(screen.getByRole("group", { name })).getByRole("radio", { name: status }),
    );
  choose("About logs", "In place");
  choose("About vendor", "Not needed");
  expect(screen.getByLabelText("Why it isn’t needed")).toHaveProperty("required", true);
  type("Why it isn’t needed", "We built it.");
  screen.getByText("2 of 3 chosen");
  await expectAccessible();

  // Somebody else filled in one of them at the same time.
  const theirs = before.safeguards.map((one) =>
    one.id === "vendor" ? { ...one, status: "planned" as const, note: "Ask for the report." } : one,
  );
  const now = { ...before, revision: 4, safeguards: theirs };
  const second = api({ ...answers, [`GET ${ONE}`]: [200, now] });
  press("Save");
  const shown = within(await screen.findByRole("region", { name: "Saved by somebody else" }));
  shown.getByText(/Ask for the report/);
  expect(bodies(fetch, "PATCH")).toEqual([]);
  const third = api({ ...answers, [`PATCH ${ONE}/safeguards`]: [200, now] });
  press("Save");
  await screen.findByText("Saved the safeguards.");
  expect(bodies(second, "PATCH")).toHaveLength(1);
  expect(bodies(third, "PATCH")).toEqual([
    {
      based_on: 4,
      safeguards: [
        { control: "logs", status: "in_place", note: "" },
        { control: "vendor", status: "not_needed", note: "We built it." },
      ],
    },
  ]);
});

it("starts an approval with a condition for each gap", async () => {
  const waiting: Review = {
    ...REVIEW,
    state: "in_review",
    missing: [],
    moves: ["approve"],
    steps: [STEP],
    safeguards: [
      safeguard("logs", { status: "planned", note: "Ask the vendor." }),
      safeguard("people", { status: "in_place" }),
    ],
  };
  const fetch = api({
    ...signedIn,
    [`GET ${ONE}`]: [200, waiting],
    [`POST ${ONE}/decision`]: [200, { ...waiting, moves: [], conditions: [CONDITION] }],
  });
  show(PAGE);
  await screen.findByText("No evidence provided");
  press("Approve");
  screen.getByText(/1 safeguard is in place without evidence/);
  const gap = within(screen.getByRole("group", { name: "Gap: About logs" }));
  expect(gap.getByLabelText("What has to happen")).toHaveProperty("value", "Ask the vendor.");
  expect(gap.queryByRole("button")).toBeNull();
  await gap.findByRole("option", { name: "Ben" });
  await expectAccessible();
  type("Why it may be used", "Fine.");
  type("Approved until", "2028-01-01");
  fireEvent.change(gap.getByLabelText("Who does it"), { target: { value: "m2" } });
  fireEvent.change(gap.getByLabelText("Until"), { target: { value: "2027-06-01" } });
  press("Approve");
  await screen.findByText("Approved.");
  expect(bodies(fetch, "POST")[0].conditions).toEqual([
    { control: "logs", text: "Ask the vendor.", person_id: "m2", due: "2027-06-01" },
  ]);
});

it("records a condition as done", async () => {
  const approved: Review = {
    ...REVIEW,
    state: "decided",
    missing: [],
    moves: [],
    steps: [STEP],
    conditions: [CONDITION],
  };
  const done = { done_at: "2027-01-20T10:00:00Z", done_by: "Olga", done_note: "All five came." };
  const fetch = api({
    ...signedIn,
    [`GET ${ONE}`]: [200, approved],
    "POST organisations/o1/conditions/c1/done": [
      200,
      { ...approved, conditions: [{ ...CONDITION, ...done, may_complete: false }] },
    ],
  });
  show(PAGE);
  await screen.findByText("Train the recruiters");
  press("Record as done: Train the recruiters");
  type("What was done", "All five came.");
  await expectAccessible();
  press("Save");
  await screen.findByText("Recorded as done by Olga, 20 January 2027");
  expect(bodies(fetch, "POST")).toEqual([{ note: "All five came.", url: "" }]);
  expect(screen.queryByRole("button", { name: /Record as done/ })).toBeNull();
});

it("lists open conditions on the overview, and each approval only once", () => {
  const today = Date.parse("2027-02-05T12:00:00Z");
  const decision = {
    outcome: "approved" as const,
    valid_until: "2028-01-01",
    version: 1,
    level: "high" as const,
    standing: "overdue" as const,
  };
  const found = attention(
    [{ id: "s1", name: "Scout", stage: "in_use", owner: REVIEW.owner, vendor: "", version: 1 }],
    [
      {
        id: "r1",
        system_id: "s1",
        system_name: "Scout",
        state: "decided",
        created_at: "",
        started_by: "",
        last_step: null,
        decision,
      },
    ],
    [CONDITION, { ...CONDITION, id: "c2", due: "2027-03-01" }],
    today,
  );
  expect(found.map(({ title, items }) => [title, items.map((one) => one.words)])).toEqual([
    [
      "Conditions to meet",
      [
        "Train the recruiters. Olga, overdue since 1 February 2027",
        "Train the recruiters. Olga, due 1 March 2027",
      ],
    ],
  ]);
});

it("puts safeguards and conditions into words in the audit log", () => {
  const say = (event: string, changes: object) =>
    inWords({ event, changes: { name: [null, "Scout"], ...changes } } as never);
  expect(
    say("review.safeguard_set", {
      control: [null, "Its logs are kept"],
      status: [null, "missing"],
    }),
  ).toBe("recorded “Its logs are kept” for Scout as missing");
  expect(say("review.condition_done", { due: [null, "2027-02-01"] })).toBe(
    "recorded a condition of Scout as done. It was due on 1 February 2027",
  );
});
