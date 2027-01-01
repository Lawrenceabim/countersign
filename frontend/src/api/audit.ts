import { call } from "./client";
import { ROLES, type Role, roleNames } from "./organisations";
import {
  type Classification,
  levelWords,
  plainDay,
  QUESTIONS,
  type Question,
  RISK_PARTS,
  type RiskPart,
  SAFEGUARD,
  type SafeguardStatus,
  SEVERITY,
  type Severity,
} from "./reviews";
import type { components, paths } from "./schema";
import { PARTS, type Part, STAGES, type Stage } from "./systems";

export type AuditEvent = components["schemas"]["AuditEvent"];

type Query = NonNullable<
  paths["/api/v1/organisations/{organisation_id}/audit-events"]["get"]["parameters"]["query"]
>;
export type Kind = NonNullable<Query["kind"]>;

export const KINDS = {
  system: "AI systems",
  review: "Reviews and decisions",
  member: "Members",
  invitation: "Invitations",
  account: "Sign-ins and passwords",
  organisation: "The organisation",
} as const satisfies Record<Kind, string>;

/** What somebody filled in. `from` and `to` are days in their own time zone, both included. */
export type Search = { q: string; kind: Kind | ""; from: string; to: string };
export const NO_SEARCH: Search = { q: "", kind: "", from: "", to: "" };

const midnight = (day: string, plus = 0) => {
  const date = new Date(`${day}T00:00`);
  date.setDate(date.getDate() + plus);
  return date.toISOString();
};

/** Newest first. `before` is the last event that is already on the page. */
export function auditEvents(organisation_id: string, search = NO_SEARCH, before?: string) {
  const { q, kind, from, to } = search;
  const query: Query = {
    ...(q.trim() && { q: q.trim() }),
    ...(kind && { kind }),
    ...(from && { since: midnight(from) }),
    ...(to && { until: midnight(to, 1) }),
    ...(before && { before }),
  };
  return call("get", "/api/v1/organisations/{organisation_id}/audit-events", {
    ids: { organisation_id },
    query,
  });
}

type Changes = AuditEvent["changes"];

const labels: Record<string, readonly [string, string]> = {
  ...PARTS,
  ...QUESTIONS,
  ...RISK_PARTS,
} satisfies Record<Part | Question | RiskPart, readonly [string, string]>;
const partNames = (parts: unknown) =>
  Array.isArray(parts)
    ? parts.map((part) => labels[part]?.[0].toLowerCase() ?? part).join(", ")
    : "";

const severityName = (severity: unknown) =>
  (SEVERITY[severity as Severity]?.[0] ?? String(severity)).toLowerCase();

const levelName = (level: unknown) =>
  levelWords(level as Classification["level"])?.[0] ?? String(level);

const stageName = (stage: unknown) => STAGES[stage as Stage] ?? String(stage);

function describeFacts(system: string, { name, stage, in_use_since }: Changes): string {
  const parts = [];
  if (name && name[0] !== name[1]) parts.push(`the name from ${name[0]} to ${name[1]}`);
  if (stage) parts.push(`the stage from “${stageName(stage[0])}” to “${stageName(stage[1])}”`);
  if (in_use_since)
    parts.push(
      `the start of use from ${in_use_since[0] ?? "unknown"} to ${in_use_since[1] ?? "unknown"}`,
    );
  return `changed ${system}: ${parts.join(", and ")}`;
}

/** One sentence about the event, without the name of who did it. */
export function describe({ event, person, changes }: AuditEvent): string {
  const who = person?.name ?? "someone";
  const roles = (when: 0 | 1) => {
    const list = changes.roles?.[when];
    return Array.isArray(list) ? roleNames(list.filter((role): role is Role => role in ROLES)) : "";
  };
  const email = (when: 0 | 1) => String(changes.email?.[when] ?? "someone");
  const system = String(changes.name?.[1] ?? "an AI system");
  switch (event) {
    case "organisation.created":
      return `created the organisation ${changes.name?.[1] ?? ""}`.trim();
    case "invitation.created":
      return changes.email?.[0]
        ? `replaced the invitation for ${email(1)}, now as ${roles(1)}`
        : `invited ${email(1)} as ${roles(1)}`;
    case "invitation.withdrawn":
      return `withdrew the invitation for ${email(0)}`;
    case "member.joined":
      return `joined as ${roles(1)}`;
    case "member.roles_changed":
      return `changed ${who}’s roles from ${roles(0)} to ${roles(1)}`;
    case "member.removed":
      return `removed ${who}, who was ${roles(0)}`;
    case "member.left":
      return `left, and was ${roles(0)}`;
    case "system.registered":
      return `registered the AI system ${system}${person ? `, looked after by ${who}` : ""}`;
    case "system.changed":
      return describeFacts(system, changes);
    case "system.owner_changed":
      return changes.owner?.[1]
        ? `made ${changes.owner[1]} the owner of ${system}`
        : `left ${system} without an owner. Before, it was ${changes.owner?.[0]}`;
    case "system.described":
      return `saved version ${changes.version?.[1]} of ${system}. Changed: ${partNames(changes.parts?.[1])}`;
    case "review.started":
      return `started a review of ${system}`;
    case "review.assessed":
      return `wrote in the assessment of ${system}: ${partNames(changes.parts?.[1])}`;
    case "review.screened":
      return `answered the questions about the EU AI Act for ${system}. Suggested level: “${levelName(changes.level?.[1])}”`;
    case "review.safeguard_set":
      return `recorded “${changes.control?.[1]}” for ${system} as ${(SAFEGUARD[changes.status?.[1] as SafeguardStatus] ?? String(changes.status?.[1])).toLowerCase()}`;
    case "review.condition_done":
      return `recorded a condition of ${system} as done. It was due on ${plainDay(String(changes.due?.[1]))}`;
    case "review.classified":
      return changes.level?.[0] === changes.level?.[1]
        ? `confirmed the EU AI Act level of ${system}: “${levelName(changes.level?.[1])}”`
        : `set the EU AI Act level of ${system} to “${levelName(changes.level?.[1])}”. Suggested was “${levelName(changes.level?.[0])}”`;
    case "review.risk_added":
      return `added a ${severityName(changes.severity?.[1])} risk to the review of ${system}`;
    case "review.risk_changed":
      return changes.severity
        ? `changed a risk of ${system} from ${severityName(changes.severity[0])} to ${severityName(changes.severity[1])}`
        : `reworded a risk of ${system}: ${partNames(changes.parts?.[1])}`;
    case "review.risk_removed":
      return `removed a ${severityName(changes.severity?.[0])} risk from the review of ${system}`;
    case "review.submitted":
      return `sent ${system} for review, as described in version ${changes.version?.[1]}`;
    case "review.returned":
      return `asked for changes in the review of ${system}`;
    case "review.withdrawn":
      return `withdrew the review of ${system}`;
    case "review.decided":
      return changes.outcome?.[1] === "approved"
        ? `approved ${system} until ${plainDay(String(changes.valid_until?.[1]))}, as described in version ${changes.version?.[1]}${changes.conditions ? `. Conditions: ${changes.conditions[1]}` : ""}`
        : `rejected ${system}, as described in version ${changes.version?.[1]}`;
    case "account.signed_in":
      return "signed in";
    case "account.password_changed":
      return "changed their password";
    case "account.password_reset":
      return "set a new password with a link from Countersign’s operator";
    default:
      // A newer API may record something that this page doesn't know yet. Never hide it.
      return event;
  }
}

/** Who did it. A person who joins is the subject, also when a command on the server added them. */
export function actorName({ event, actor, person }: AuditEvent): string {
  if (actor) return actor.name;
  return event === "member.joined" && person ? person.name : "Countersign’s operator";
}
