import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describe as inWords } from "../api/audit";
import type { Classification, Review, ScreeningQuestion } from "../api/reviews";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";

const ONE = "organisations/o1/reviews/r1";
const PAGE = "/organisations/o1/reviews/r1";
const ask = (
  id: string,
  needs: ScreeningQuestion["needs"],
  options: string[] = [],
): ScreeningQuestion => ({
  id,
  text: `About ${id}?`,
  help: "",
  article: "Article 1",
  needs,
  options: options.map((one) => ({ id: one, text: `It does ${one}`, article: "Article 2" })),
});
const signedIn: Record<string, Answer> = {
  "GET session": [200, { user: { id: "u1", email: "ada@example.com", name: "Ada" } }],
  "GET organisations": [
    200,
    [{ id: "o1", name: "Northwind", roles: ["reviewer"], allowed_actions: ["view"] }],
  ],
  "GET organisations/o1/screening-questions": [
    200,
    [
      ask("is_ai", "always"),
      ask("area", "scope", ["work", "credit"]),
      ask("profiling", "area"),
      ask("talks", "scope"),
    ],
  ],
};
const FOUND: Classification = {
  rules: "1",
  source: "https://example.com/law",
  text_of: "2026-07-27",
  level: "high",
  findings: [{ level: "high", question: "area", article: "Annex III, point 4", text: "Hiring." }],
  open: [],
  notes: ["You may be the provider."],
  answers: [{ question: "About is_ai?", answer: "Yes" }],
  confirmed: null,
  duties: [
    { article: "Article 26(2)", text: "Let trained people oversee it.", since: "2027-12-02" },
  ],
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
  safeguards: [],
  conditions: [],
  decision: null,
  missing: ["screening"],
  moves: ["edit"],
};
const IN_REVIEW: Review = {
  ...REVIEW,
  state: "in_review",
  missing: [],
  moves: ["return", "classify"],
  classification: FOUND,
  steps: [
    {
      kind: "submitted",
      created_at: "2027-01-01T10:00:00Z",
      by: "Olga",
      number: 1,
      version: 1,
      note: "",
      content: { need: "", oversight: "", limits: "", informed: "", risks: [] },
    },
  ],
};
const bodies = (fetch: ReturnType<typeof api>, method: string) =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([, init]) => JSON.parse(String(init?.body)));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const group = (name: string) => within(screen.getByRole("group", { name: `About ${name}?` }));

beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the questions", () => {
  const open = async (review = REVIEW, more: Record<string, Answer> = {}) => {
    const fetch = api({
      ...signedIn,
      [`GET ${ONE}`]: [200, review],
      [`PUT ${ONE}/screening`]: [200, { ...review, missing: [], classification: FOUND }],
      ...more,
    });
    show(PAGE);
    fireEvent.click(
      await screen.findByRole("button", { name: /Answer the questions|Change the answers/ }),
    );
    await screen.findByRole("group", { name: "About is_ai?" });
    return fetch;
  };

  it("shows a question only when it matters", async () => {
    const fetch = await open();
    expect(screen.queryByRole("group", { name: "About profiling?" })).toBeNull();
    fireEvent.click(group("area").getByLabelText("It does work"));
    group("profiling").getByLabelText("I don’t know");
    fireEvent.click(group("is_ai").getByLabelText("No"));
    expect(screen.queryByRole("group", { name: "About area?" })).toBeNull();
    fireEvent.click(group("is_ai").getByLabelText("Yes"));
    await expectAccessible();
    press("Save");
    await screen.findByText("Saved the answers about the EU AI Act.");
    expect(bodies(fetch, "PUT")).toEqual([
      { based_on: 3, answers: { area: ["work"], is_ai: ["yes"] } },
    ]);
    // A suggestion, and it says so.
    screen.getByText("Suggested level");
    screen.getByText("This comes from the answers. A reviewer has to confirm it.");
  });

  it("lets “none” and “I don’t know” stand alone", async () => {
    await open();
    const area = group("area");
    const on = () =>
      (area.getAllByRole("checkbox") as HTMLInputElement[])
        .filter((one) => one.checked)
        .map((one) => one.closest("label")?.textContent);
    fireEvent.click(area.getByLabelText("It does work"));
    fireEvent.click(area.getByLabelText("It does credit"));
    expect(on()).toEqual(["It does work", "It does credit"]);
    fireEvent.click(area.getByLabelText("None of this"));
    expect(on()).toEqual(["None of this"]);
    fireEvent.click(area.getByLabelText("It does credit"));
    expect(on()).toEqual(["It does credit"]);
    fireEvent.click(area.getByLabelText("It does credit"));
    expect(on()).toEqual([]);
  });

  it("shows in words what somebody else answered in the meantime", async () => {
    const answers: Record<string, Answer> = {
      [`PUT ${ONE}/screening`]: [409, { code: "outdated", detail: "Somebody was faster." }],
    };
    await open({ ...REVIEW, screening: { is_ai: ["yes"] } }, answers);
    api({
      ...signedIn,
      ...answers,
      [`GET ${ONE}`]: [
        200,
        { ...REVIEW, revision: 5, screening: { is_ai: ["yes"], area: ["work", "credit"] } },
      ],
    });
    press("Save");
    const box = within(await screen.findByRole("region", { name: "Saved by somebody else" }));
    box.getByText("About area?");
    box.getByText(/It does work\s+It does credit/);
  });
});

describe("the stack of levels", () => {
  const marked = () =>
    within(screen.getByRole("list", { name: /Levels of the EU AI Act/ }))
      .getAllByRole("listitem")
      .filter((one) => one.getAttribute("aria-current"))
      .map((one) => one.textContent);

  it.each([
    ["the suggested level", FOUND, ["High risk: this system"]],
    [
      "the confirmed level, if there is one",
      {
        ...FOUND,
        confirmed: {
          level: "minimal" as const,
          reason: "x",
          by: "Ada",
          at: "2027-01-01T11:00:00Z",
        },
      },
      ["No special duties: this system"],
    ],
    ["nothing while it isn't clear", { ...FOUND, level: "unclear" as const }, []],
  ])("marks %s", async (_, classification, expected) => {
    api({ ...signedIn, [`GET ${ONE}`]: [200, { ...IN_REVIEW, classification }] });
    show(PAGE);
    await screen.findByRole("heading", { name: "EU AI Act" });
    expect(marked()).toEqual(expected);
  });
});

describe("the reviewer's answer", () => {
  it("confirms the suggestion, and shows why and what follows", async () => {
    const confirmed = { level: "high" as const, reason: "", by: "Ada", at: "2027-01-01T11:00:00Z" };
    const fetch = api({
      ...signedIn,
      [`GET ${ONE}`]: [200, IN_REVIEW],
      [`POST ${ONE}/classification`]: [
        200,
        { ...IN_REVIEW, classification: { ...FOUND, confirmed } },
      ],
    });
    show(PAGE);
    await screen.findByText("Hiring.");
    screen.getByText("You may be the provider.");
    screen.getByText("Article 26(2), from 2 December 2027");
    screen.getByText(/A reviewer has to confirm the level under the EU AI Act before/);
    await expectAccessible();
    press("Confirm the level");
    await expectAccessible();
    press("Confirm");
    await screen.findByText("Confirmed level");
    expect(bodies(fetch, "POST")).toEqual([{ based_on: 3, level: "high", reason: "" }]);
    screen.getByText(/Ada confirmed the level under the EU AI Act/);
  });

  it("wants a reason for another level, and suggests none if it isn't clear", async () => {
    api({
      ...signedIn,
      [`GET ${ONE}`]: [
        200,
        { ...IN_REVIEW, classification: { ...FOUND, level: "unclear", open: ["About talks?"] } },
      ],
    });
    show(PAGE);
    await screen.findByText("Not clear");
    screen.getByText("About talks?");
    press("Confirm the level");
    const level = screen.getByLabelText("Level under the EU AI Act");
    expect(level).toHaveProperty("value", "");
    expect(level).toHaveProperty("required", true);
    fireEvent.change(level, { target: { value: "minimal" } });
    expect(screen.getByLabelText("Why you chose another level")).toHaveProperty("required", true);
  });
});

it("says in the audit log what was suggested and what a person chose", () => {
  const event = (name: string, level: [string | null, string]) =>
    inWords({
      id: "1",
      event: name,
      created_at: "",
      actor: null,
      person: null,
      changes: { name: [null, "Scout"], level },
    } as never);
  expect(event("review.screened", [null, "unclear"])).toMatch(/Suggested level: “Not clear”/);
  expect(event("review.classified", ["high", "high"])).toBe(
    "confirmed the EU AI Act level of Scout: “High risk”",
  );
  expect(event("review.classified", ["unclear", "minimal"])).toMatch(
    /to “No special duties”. Suggested was “Not clear”/,
  );
});
