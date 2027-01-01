import { call } from "./client";
import { ROLES, type Role, roleNames } from "./organisations";
import type { components } from "./schema";
import { PARTS, type Part, STAGES, type Stage } from "./systems";

export type AuditEvent = components["schemas"]["AuditEvent"];

/** Newest first. `before` is the last event that is already on the page. */
export const auditEvents = (organisation_id: string, before?: string) =>
  call("get", "/api/v1/organisations/{organisation_id}/audit-events", {
    ids: { organisation_id },
    query: before ? { before } : {},
  });

type Changes = AuditEvent["changes"];

const partNames = (parts: unknown) =>
  Array.isArray(parts)
    ? parts.map((part) => PARTS[part as Part]?.[0].toLowerCase() ?? part).join(", ")
    : "";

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
    case "account.signed_in":
      return "signed in";
    case "account.password_changed":
      return "changed their password";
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
