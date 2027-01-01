import { call } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type ReviewRow = Schemas["ReviewRow"];
export type Review = Schemas["Review"];
export type ReviewState = Review["state"];
export type Step = Schemas["Step"];
export type Sent = Schemas["Sent"];
export type SavedRisk = Schemas["Risk"];
export type Decision = Schemas["Decision"];
export type DecisionRecord = Schemas["Record"];
export type Classification = Schemas["Classification"];
export type Suggestion = Schemas["Suggestion"];
export type Screening = Review["screening"];
export type ScreeningQuestion = Schemas["Question"];
export type Level = NonNullable<Classification["confirmed"]>["level"];
export type Safeguard = Schemas["Safeguard"];
export type SafeguardStatus = NonNullable<Safeguard["status"]>;
export type Condition = Schemas["Condition"];
export type NewCondition = Schemas["WriteCondition"];
export type Severity = SavedRisk["severity"];

export const STATES = {
  draft: "Draft",
  in_review: "In review",
  changes_requested: "Changes requested",
  withdrawn: "Withdrawn",
  decided: "Decided",
} as const satisfies Record<ReviewState, string>;

export const OUTCOME = { approved: "Approved", rejected: "Rejected" } as const satisfies Record<
  Decision["outcome"],
  string
>;

/** The questions of the assessment. If one gets a new meaning, the API needs a new name for it. */
export const QUESTIONS = {
  need: ["Why it is needed", "What gets better with it, and what people would do without it."],
  oversight: ["Human control", "Who checks its results, and how they can overrule or stop it."],
  limits: [
    "Known limits",
    "Where it is weak or wrong, and how you know. “Nobody has tested it” is an answer too.",
  ],
  informed: ["What people are told", "How the people it affects find out that AI is involved."],
} as const;
export type Question = keyof typeof QUESTIONS;
export const ALL_QUESTIONS = Object.keys(QUESTIONS) as Question[];
export type Answers = Record<Question, string>;

export const SEVERITY = {
  minor: ["Minor", "a nuisance that is quickly put right"],
  serious: ["Serious", "real harm that can be put right, such as lost money or a lost chance"],
  severe: ["Severe", "lasting harm to somebody’s health, safety or rights"],
} as const satisfies Record<Severity, readonly [string, string]>;

export const RISK_PARTS = {
  harm: ["What could go wrong", "One thing that could happen, in plain words."],
  who: ["Who could be harmed", "For example, applicants with gaps in their work history."],
  severity: ["How bad it would be for them", ""],
  treatment: [
    "What you do about it",
    "Say what is in place and what is only planned. Leave it empty if nothing is.",
  ],
} as const;
export type RiskPart = keyof typeof RISK_PARTS;
export type Risk = Omit<SavedRisk, "id">;

/** Where a system stands under the EU AI Act. Our words for it, and not those of the law. */
export const LEVEL = {
  prohibited: ["Prohibited practice", "The law bans this use."],
  high: ["High risk", "Allowed, with many duties."],
  transparency: ["Transparency duties", "Allowed. People have to know that it is AI."],
  minimal: ["No special duties", "Allowed. Only the duty to help your people understand AI."],
  outside: ["Outside the AI Act", "The AI Act doesn’t apply. Other laws still do."],
} as const satisfies Record<Level, readonly [string, string]>;
export const UNCLEAR = [
  "Not clear",
  "Something is still unknown, and it could make the level stricter.",
] as const;
export const levelWords = (level: Classification["level"]) =>
  level === "unclear" ? UNCLEAR : LEVEL[level];

export const SAFEGUARD = {
  in_place: "In place",
  planned: "Planned",
  missing: "Missing",
  not_needed: "Not needed",
} as const satisfies Record<SafeguardStatus, string>;
/** An approval needs a condition for each of these. */
export const isGap = ({ status }: Safeguard) => status === "planned" || status === "missing";

const ALL = "/api/v1/organisations/{organisation_id}/reviews" as const;
const ONE = `${ALL}/{review_id}` as const;
const OF_SYSTEM = "/api/v1/organisations/{organisation_id}/systems/{system_id}/reviews" as const;

export const reviews = (organisation_id: string) => call("get", ALL, { ids: { organisation_id } });
export const reviewsOf = (organisation_id: string, system_id: string) =>
  call("get", OF_SYSTEM, { ids: { organisation_id, system_id } });
export const startReview = (organisation_id: string, system_id: string) =>
  call("post", OF_SYSTEM, { ids: { organisation_id, system_id } });

type Ids = { organisation_id: string; review_id: string };
/** `based_on` is the revision that was on the screen. The API refuses if there is a newer one. */
type Based<T = unknown> = T & { based_on: number };

export const review = (ids: Ids) => call("get", ONE, { ids });
export const writeAnswers = (ids: Ids, body: Based<Answers>) =>
  call("put", `${ONE}/assessment`, { ids, body });
export const screeningQuestions = (organisation_id: string) =>
  call("get", "/api/v1/organisations/{organisation_id}/screening-questions", {
    ids: { organisation_id },
  });
export const answerScreening = (ids: Ids, body: Based<{ answers: Screening }>) =>
  call("put", `${ONE}/screening`, { ids, body });
export const classify = (ids: Ids, body: Based<{ level: Level; reason: string }>) =>
  call("post", `${ONE}/classification`, { ids, body });
export type SafeguardWords = Pick<Safeguard, "note" | "evidence"> & { status: SafeguardStatus };
export const setSafeguard = (ids: Ids, body: Based<SafeguardWords & { control: string }>) =>
  call("put", `${ONE}/safeguards`, { ids, body: body as Schemas["SetSafeguard"] });
/** Several at once. The evidence stays as it is. */
export const setSafeguards = (
  ids: Ids,
  body: Based<{ safeguards: { control: string; status: SafeguardStatus; note: string }[] }>,
) => call("patch", `${ONE}/safeguards`, { ids, body: body as Schemas["SetSafeguards"] });
export const openConditions = (organisation_id: string) =>
  call("get", "/api/v1/organisations/{organisation_id}/conditions", { ids: { organisation_id } });
export const completeCondition = (
  organisation_id: string,
  condition_id: string,
  body: { note: string; url: string },
) =>
  call("post", "/api/v1/organisations/{organisation_id}/conditions/{condition_id}/done", {
    ids: { organisation_id, condition_id },
    body,
  });
export const addRisk = (ids: Ids, body: Based<Risk>) => call("post", `${ONE}/risks`, { ids, body });
export const changeRisk = (ids: Ids, risk_id: string, body: Based<Risk>) =>
  call("put", `${ONE}/risks/{risk_id}`, { ids: { ...ids, risk_id }, body });
export const removeRisk = (ids: Ids, risk_id: string, query: Based) =>
  call("delete", `${ONE}/risks/{risk_id}`, { ids: { ...ids, risk_id }, query });
export const submitReview = (ids: Ids, body: Based<{ version: number }>) =>
  call("post", `${ONE}/submit`, { ids, body });
export const returnReview = (ids: Ids, body: Based<{ note: string }>) =>
  call("post", `${ONE}/return`, { ids, body });
export const withdrawReview = (ids: Ids, body: Based<{ note: string }>) =>
  call("post", `${ONE}/withdraw`, { ids, body });

export const decide = (
  ids: Ids,
  body: Based<{
    outcome: Decision["outcome"];
    reason: string;
    valid_until: string | null;
    conditions: NewCondition[];
  }>,
) => call("post", `${ONE}/decision`, { ids, body });
export const decisionRecord = (ids: Ids) => call("get", `${ONE}/decision`, { ids });

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });
/** For a date without a time. Read as UTC, it would be the day before in America. */
export const plainDay = (date: string) => day.format(new Date(`${date}T00:00`));

/** What a decision is worth today, and whether somebody has to do something about it. */
export function standing(decision: Decision | undefined): { words: string; open: boolean } {
  const until = plainDay(decision?.valid_until ?? "2000-01-01");
  switch (decision?.standing) {
    case "approved":
      return { words: `Approved until ${until}`, open: false };
    case "changed":
      return { words: "Approved, but changed since", open: true };
    case "overdue":
      return { words: "Approved, but a condition is overdue", open: true };
    case "expired":
      return { words: `Approval ended on ${until}`, open: true };
    case "rejected":
      return { words: "Rejected", open: false };
    default:
      return { words: "No decision yet", open: true };
  }
}

/** The newest review with a decision, for each system. The API lists the newest first. */
export function decidedReviews(rows: ReviewRow[]): Map<string, ReviewRow> {
  const found = new Map<string, ReviewRow>();
  for (const row of rows)
    if (row.decision && !found.has(row.system_id)) found.set(row.system_id, row);
  return found;
}

/** What differs between two submissions, in words. */
export function changedSince(now: Step, before: Step): string[] {
  const [a, b] = [now.content, before.content];
  if (!a || !b) return [];
  const names: string[] = ALL_QUESTIONS.filter((one) => a[one] !== b[one]).map((one) =>
    QUESTIONS[one][0].toLowerCase(),
  );
  const act = (sent: Sent) => JSON.stringify(sent.classification?.answers);
  if (act(a) !== act(b)) names.push("answers about the EU AI Act");
  if (JSON.stringify(a.safeguards) !== JSON.stringify(b.safeguards)) names.push("safeguards");
  const parts = Object.keys(RISK_PARTS) as RiskPart[];
  const flat = (sent: Sent) => JSON.stringify(sent.risks.map((risk) => parts.map((p) => risk[p])));
  if (flat(a) !== flat(b)) names.push("risks");
  if (now.version !== before.version) names.push("description of the system");
  return names;
}
