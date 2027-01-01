import { call } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type ReviewRow = Schemas["ReviewRow"];
export type Review = Schemas["Review"];
export type ReviewState = Review["state"];
export type Step = Schemas["Step"];
export type Sent = Schemas["Sent"];
export type SavedRisk = Schemas["Risk"];
export type Severity = SavedRisk["severity"];

export const STATES = {
  draft: "Draft",
  in_review: "In review",
  changes_requested: "Changes requested",
  withdrawn: "Withdrawn",
} as const satisfies Record<ReviewState, string>;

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

/** What differs between two submissions, in words. */
export function changedSince(now: Step, before: Step): string[] {
  const [a, b] = [now.content, before.content];
  if (!a || !b) return [];
  const names: string[] = ALL_QUESTIONS.filter((one) => a[one] !== b[one]).map((one) =>
    QUESTIONS[one][0].toLowerCase(),
  );
  const parts = Object.keys(RISK_PARTS) as RiskPart[];
  const flat = (sent: Sent) => JSON.stringify(sent.risks.map((risk) => parts.map((p) => risk[p])));
  if (flat(a) !== flat(b)) names.push("risks");
  if (now.version !== before.version) names.push("description of the system");
  return names;
}
