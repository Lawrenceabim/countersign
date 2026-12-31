import { call } from "./client";
import { ROLES, type Role, roleNames } from "./organisations";

type Person = { name: string; email: string };
export type AuditEvent = {
  id: string;
  created_at: string;
  event: string;
  actor: Person | null;
  person: Person | null;
  record_id: string;
  /** For each field, the value before and after. */
  changes: Record<string, [before: unknown, after: unknown]>;
  request_id: string | null;
};
export type AuditPage = { events: AuditEvent[]; has_older: boolean };

/** Newest first. `before` is the last event that is already on the page. */
export async function auditEvents(organisation: string, before?: string): Promise<AuditPage> {
  const query = before ? `?before=${before}` : "";
  return (await call("GET", `organisations/${organisation}/audit-events${query}`)).json();
}

/** One sentence about the event, without the name of who did it. */
export function describe({ event, person, changes }: AuditEvent): string {
  const who = person?.name ?? "someone";
  const roles = (when: 0 | 1) => {
    const list = changes.roles?.[when];
    return Array.isArray(list) ? roleNames(list.filter((role): role is Role => role in ROLES)) : "";
  };
  const email = (when: 0 | 1) => String(changes.email?.[when] ?? "someone");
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
