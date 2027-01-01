import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Decision, DecisionRecord, Review, ReviewRow, Step } from "../api/reviews";
import type { SystemRow } from "../api/systems";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";
import { attention } from "./OverviewPage";

const ONE = "organisations/o1/reviews/r1";
const PAGE = "/organisations/o1/reviews/r1";
const signedIn: Record<string, Answer> = {
  "GET session": [200, { user: { id: "u1", email: "ada@example.com", name: "Ada" } }],
  "GET organisations/o1/members": [200, []],
  "GET organisations": [
    200,
    [{ id: "o1", name: "Northwind", roles: ["contributor"], allowed_actions: ["view"] }],
  ],
};
const RISK = {
  id: "k1",
  harm: "Suitable people are sorted out.",
  who: "Applicants",
  severity: "serious" as const,
  treatment: "",
};
const ANSWERS = { need: "Time", oversight: "A recruiter", limits: "Gaps", informed: "The advert" };
const DRAFT: Review = {
  id: "r1",
  system_id: "s1",
  system_name: "Scout",
  owner: { id: "m1", name: "Ada" },
  state: "draft",
  revision: 3,
  created_at: "2027-01-01T09:00:00Z",
  started_by: "Ada",
  description: {
    number: 1,
    created_at: "2026-12-31T10:00:00Z",
    created_by: "Ada",
    reason: "",
    purpose: "Sorts job applications.",
    vendor: "Acme",
    model: "",
    data_used: "",
    people: "Applicants",
    regions: "",
  },
  latest_version: 1,
  ...ANSWERS,
  risks: [RISK],
  steps: [],
  screening: {},
  classification: null,
  safeguards: [],
  conditions: [],
  decision: null,
  missing: [],
  moves: ["edit", "submit", "withdraw"],
};
const SENT: Step = {
  kind: "submitted",
  created_at: "2027-01-01T10:00:00Z",
  by: "Ada",
  number: 1,
  version: 1,
  note: "",
  content: { ...ANSWERS, risks: [RISK] },
};
const BACK: Step = {
  ...SENT,
  kind: "returned",
  by: "Rita",
  number: 2,
  note: "Who checks it?",
  content: null,
};
const sent = (fetch: ReturnType<typeof api>, method: string) =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([, init]) => JSON.parse(String(init?.body)));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const OUTDATED: Answer = [409, { code: "outdated", detail: "Somebody was faster." }];

beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("lists what waits for a reviewer first", async () => {
  const row = (id: string, state: ReviewRow["state"], last_step: ReviewRow["last_step"]) => ({
    id,
    system_id: id,
    system_name: `System ${id}`,
    state,
    created_at: "2027-01-01T09:00:00Z",
    started_by: "Ada",
    last_step,
    decision: null,
  });
  api({
    ...signedIn,
    "GET organisations/o1/reviews": [
      200,
      [
        row("a", "draft", null),
        row("b", "in_review", { kind: "submitted", created_at: SENT.created_at, by: "Ben" }),
      ],
    ],
  });
  show("/organisations/o1/reviews");
  const waiting = within(await screen.findByRole("region", { name: "Waiting for an answer" }));
  waiting.getByRole("link", { name: "System b" });
  waiting.getByText("Sent by Ben, 1 January 2027");
  screen.getByText("Started by Ada, 1 January 2027");
  await expectAccessible();
});

describe("the page of a review", () => {
  it("says what is missing and lets nobody send it before", async () => {
    api({
      ...signedIn,
      [`GET ${ONE}`]: [
        200,
        { ...DRAFT, oversight: "", risks: [], missing: ["oversight", "risks"] },
      ],
    });
    show(PAGE);
    const button = await screen.findByRole("button", { name: "Send for review" });
    expect(button).toHaveProperty("disabled", true);
    screen.getByText("At least one risk");
    screen.getByText("Not answered");
    await expectAccessible();
  });

  it("sends the version that was on the screen", async () => {
    const fetch = api({
      ...signedIn,
      [`GET ${ONE}`]: [200, DRAFT],
      [`POST ${ONE}/submit`]: [
        200,
        { ...DRAFT, state: "in_review", moves: [], steps: [SENT], revision: 4 },
      ],
    });
    show(PAGE);
    await screen.findByText("Nothing is done about it yet");
    press("Send for review");
    await screen.findByRole("heading", { name: "In review" });
    expect(sent(fetch, "POST")).toEqual([{ based_on: 3, version: 1 }]);
    expect(screen.queryByRole("button", { name: /Edit|Add|Send|Withdraw/ })).toBeNull();
    screen.getByText("What was sent");
    await expectAccessible();
  });

  it("shows a reviewer that the system has changed, and wants a reason to send it back", async () => {
    const fetch = api({
      ...signedIn,
      [`GET ${ONE}`]: [
        200,
        { ...DRAFT, state: "in_review", moves: ["return"], steps: [SENT], latest_version: 2 },
      ],
      [`POST ${ONE}/return`]: [
        200,
        { ...DRAFT, state: "changes_requested", moves: ["edit"], steps: [BACK, SENT] },
      ],
    });
    show(PAGE);
    await screen.findByText(/the latest is version 2/);
    press("Ask for changes");
    expect(screen.getByLabelText("What is missing or unclear")).toHaveProperty("required", true);
    type("What is missing or unclear", "Who checks it?");
    press("Send back");
    await screen.findByText("Sent back to the owner.");
    expect(sent(fetch, "POST")).toEqual([{ based_on: 3, note: "Who checks it?" }]);
    screen.getByText("Only the owner, Ada, can send it for review.");
  });

  it("names what is new in a second submission", async () => {
    const again: Step = {
      ...SENT,
      number: 3,
      version: 2,
      content: { ...ANSWERS, oversight: "Two recruiters", risks: [RISK] },
    };
    api({
      ...signedIn,
      [`GET ${ONE}`]: [
        200,
        { ...DRAFT, state: "in_review", moves: [], steps: [again, BACK, SENT] },
      ],
    });
    show(PAGE);
    await screen.findByText("New since the last time: human control, description of the system");
  });
});

describe("two people in one review", () => {
  const open = async (answers: Record<string, Answer>) => {
    api(answers);
    show(PAGE);
    fireEvent.click(await screen.findByRole("button", { name: "Edit the assessment" }));
    type("Human control", "Mine");
  };

  it("sends an answer again when only something else has changed", async () => {
    const answers: Record<string, Answer> = { ...signedIn, [`GET ${ONE}`]: [200, DRAFT] };
    await open(answers);
    const bodies: unknown[] = [];
    vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
      if (init?.method !== "PUT")
        return Response.json({ ...DRAFT, revision: 7, risks: [RISK, { ...RISK, id: "k2" }] });
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      return body.based_on === 7
        ? Response.json({ ...DRAFT, oversight: "Mine", revision: 8 })
        : Response.json(OUTDATED[1], { status: 409 });
    });
    press("Save");
    await screen.findByText("Saved the assessment.");
    expect(bodies).toEqual([
      { ...ANSWERS, oversight: "Mine", based_on: 3 },
      { ...ANSWERS, oversight: "Mine", based_on: 7 },
    ]);
  });

  it("shows the other answer when both wrote the same one, and keeps mine", async () => {
    const answers: Record<string, Answer> = {
      ...signedIn,
      [`GET ${ONE}`]: [200, DRAFT],
      [`PUT ${ONE}/assessment`]: OUTDATED,
    };
    await open(answers);
    answers[`GET ${ONE}`] = [200, { ...DRAFT, revision: 7, oversight: "Theirs" }];
    api(answers);
    press("Save");
    const box = within(await screen.findByRole("region", { name: "Saved by somebody else" }));
    box.getByText("Theirs");
    expect(screen.getByLabelText("Human control")).toHaveProperty("value", "Mine");
    await expectAccessible();

    answers[`PUT ${ONE}/assessment`] = [200, { ...DRAFT, oversight: "Mine", revision: 8 }];
    const fetch = api(answers);
    press("Save");
    await screen.findByText("Saved the assessment.");
    expect(sent(fetch, "PUT")[0]).toMatchObject({ based_on: 7, oversight: "Mine" });
  });

  it("makes the owner read the newest page before sending it", async () => {
    const answers: Record<string, Answer> = {
      ...signedIn,
      [`GET ${ONE}`]: [200, DRAFT],
      [`POST ${ONE}/submit`]: OUTDATED,
    };
    api(answers);
    show(PAGE);
    await screen.findByRole("button", { name: "Send for review" });
    answers[`GET ${ONE}`] = [200, { ...DRAFT, revision: 7, limits: "Theirs" }];
    const fetch = api(answers);
    press("Send for review");
    await screen.findByText(/You now see the latest/);
    screen.getByText("Theirs");
    // Not a second time by itself.
    expect(sent(fetch, "POST")).toHaveLength(1);
  });
});

const APPROVED: Decision = {
  outcome: "approved",
  valid_until: "2028-01-01",
  version: 1,
  level: "high",
  standing: "approved",
};

describe("deciding", () => {
  const waiting: Review = {
    ...DRAFT,
    state: "in_review",
    steps: [SENT],
    moves: ["return", "approve", "reject"],
  };

  it("names the risks that nobody treats, and wants a reason and an end", async () => {
    const fetch = api({
      ...signedIn,
      [`GET ${ONE}`]: [200, waiting],
      [`POST ${ONE}/decision`]: [
        200,
        { ...waiting, state: "decided", moves: [], decision: APPROVED },
      ],
    });
    show(PAGE);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    screen.getByText(/Nothing is done yet about 1 of 1 risk/);
    expect(screen.getByLabelText("Why it may be used")).toHaveProperty("required", true);
    expect((screen.getByLabelText("Approved until") as HTMLInputElement).value).toMatch(/^\d{4}-/);
    await expectAccessible();
    type("Why it may be used", "People decide.");
    type("Approved until", "2028-01-01");
    press("Approve");
    await screen.findByText("Approved until 1 January 2028");
    expect(sent(fetch, "POST")).toEqual([
      {
        based_on: 3,
        outcome: "approved",
        reason: "People decide.",
        valid_until: "2028-01-01",
        conditions: [],
      },
    ]);
    screen.getByRole("link", { name: "Open the decision record" });
  });

  it("rejects without an end", async () => {
    const fetch = api({
      ...signedIn,
      [`GET ${ONE}`]: [200, waiting],
      [`POST ${ONE}/decision`]: [
        200,
        {
          ...waiting,
          state: "decided",
          moves: [],
          decision: { ...APPROVED, outcome: "rejected", valid_until: null, standing: "rejected" },
        },
      ],
    });
    show(PAGE);
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    type("Why it may not be used", "Too risky.");
    press("Reject");
    await screen.findByText("Rejected.");
    expect(sent(fetch, "POST")[0]).toMatchObject({ outcome: "rejected", valid_until: null });
  });
});

describe("the decision record", () => {
  const { reason: _, ...description } = DRAFT.description;
  const RECORD: DecisionRecord = {
    ...APPROVED,
    standing: "changed",
    intact: true,
    digest: "abc123",
    basis: {
      format: 1,
      organisation: "Northwind",
      system: { name: "Scout", stage: "in_use", in_use_since: null, owner: "Ada" },
      description,
      assessment: { ...ANSWERS, risks: [RISK] },
      submitted_by: "Ada",
      submitted_at: "2027-01-01T10:00:00Z",
      outcome: "approved",
      reason: "People decide.",
      valid_until: "2028-01-01",
      decided_by: "Paul",
      decided_at: "2027-01-01T11:00:00Z",
    },
  };

  it("keeps what was decided apart from what it is worth today", async () => {
    api({ ...signedIn, [`GET ${ONE}/decision`]: [200, RECORD] });
    show(`${PAGE}/decision`);
    await screen.findByText(/Today: Approved, but changed since. This is about version 1/);
    const paper = within(screen.getByRole("article"));
    paper.getByText("Approved until 1 January 2028.");
    paper.getByText("People decide.");
    paper.getByText("Paul");
    expect(screen.queryByText(/outside Countersign/)).toBeNull();
    await expectAccessible();
  });

  it("warns if somebody changed it in the database", async () => {
    api({ ...signedIn, [`GET ${ONE}/decision`]: [200, { ...RECORD, intact: false }] });
    show(`${PAGE}/decision`);
    await screen.findByText(/outside Countersign/);
  });
});

describe("the overview", () => {
  const TODAY = Date.parse("2027-01-01T12:00:00Z");
  const system = (id: string, over: Partial<SystemRow> = {}): SystemRow => ({
    id,
    name: id,
    stage: "in_use",
    owner: { id: "m1", name: "Ada" },
    vendor: "",
    version: 1,
    ...over,
  });
  const review = (system_id: string, decision: Decision | null): ReviewRow => ({
    id: `r-${system_id}`,
    system_id,
    system_name: system_id,
    state: decision ? "decided" : "in_review",
    created_at: "2027-01-01T09:00:00Z",
    started_by: "Ada",
    last_step: { kind: "submitted", created_at: SENT.created_at, by: "Ada" },
    decision,
  });
  const words = (all: SystemRow[], rows: ReviewRow[]) =>
    attention(all, rows, [], TODAY).map((group) => [
      group.title,
      ...group.items.map((item) => `${item.name}: ${item.words}`),
    ]);

  it("lists only what somebody has to act on", () => {
    const rejected: Decision = {
      outcome: "rejected",
      valid_until: null,
      version: 1,
      level: null,
      standing: "rejected",
    };
    const all = [
      system("fine"),
      system("changed"),
      system("ending"),
      system("refused"),
      system("unknown"),
      system("idea", { stage: "idea", owner: null }),
      system("old", { stage: "retired", owner: null }),
    ];
    const rows = [
      review("unknown", null),
      review("fine", APPROVED),
      review("changed", { ...APPROVED, standing: "changed" }),
      review("ending", { ...APPROVED, valid_until: "2027-01-20" }),
      review("refused", rejected),
      // An older decision doesn't count.
      review("fine", rejected),
      review("old", { ...APPROVED, standing: "expired" }),
    ];
    expect(words(all, rows)).toEqual([
      ["Waiting for an answer", "unknown: Sent by Ada, 1 January 2027"],
      [
        "Approvals to look at again",
        "changed: Approved, but changed since",
        "ending: Approval ends on 20 January 2027",
      ],
      [
        "In use without an approval",
        "refused: Rejected, but still in use",
        "unknown: No decision yet",
      ],
      ["Nobody looks after these", "idea: No owner"],
    ]);
  });

  it("leads to each record, and doesn't ask for the log without the right", async () => {
    api({
      ...signedIn,
      "GET organisations/o1/systems": [200, [system("s1", { name: "Scout" })]],
      "GET organisations/o1/conditions": [200, []],
      "GET organisations/o1/reviews": [200, []],
    });
    show("/organisations/o1");
    const link = await screen.findByRole("link", { name: "Scout" });
    expect(link.getAttribute("href")).toBe("/organisations/o1/systems/s1");
    await expectAccessible();
  });
});
