import type { User } from "./account";
import { call } from "./client";

export const ROLES = {
  contributor: ["Contributor", "Registers AI systems and looks after the ones assigned to them."],
  reviewer: ["Reviewer", "Checks systems, safeguards and evidence."],
  approver: ["Approver", "Decides whether a system may be used."],
  auditor: ["Auditor", "Reads everything and changes nothing. Can’t have another role."],
  admin: ["Administrator", "Manages members. Can’t approve systems."],
} as const;
export type Role = keyof typeof ROLES;
export const ALL_ROLES = Object.keys(ROLES) as Role[];
export const roleNames = (roles: Role[]) => roles.map((role) => ROLES[role][0]).join(", ");

export type Organisation = { id: string; name: string; roles: Role[]; allowed_actions: string[] };
export type Member = { id: string; name: string; email: string; roles: Role[]; is_you: boolean };
export type Invitation = { id: string; email: string; roles: Role[]; expires_at: string };
export type InvitationPreview = {
  organisation: string;
  email: string;
  roles: Role[];
  has_account: boolean;
};

const read = async <T>(path: string): Promise<T> => (await call("GET", path)).json();

export const myOrganisations = () => read<Organisation[]>("organisations");
export const members = (organisation: string) =>
  read<Member[]>(`organisations/${organisation}/members`);
export const invitations = (organisation: string) =>
  read<Invitation[]>(`organisations/${organisation}/invitations`);

export async function changeRoles(organisation: string, member: string, roles: Role[]) {
  await call("PATCH", `organisations/${organisation}/members/${member}`, { roles });
}
export async function removeMember(organisation: string, member: string) {
  await call("DELETE", `organisations/${organisation}/members/${member}`);
}
export async function withdraw(organisation: string, invitation: string) {
  await call("DELETE", `organisations/${organisation}/invitations/${invitation}`);
}

/** Returns the link for the invited person. It can't be shown again later. */
export async function invite(organisation: string, email: string, roles: Role[]): Promise<string> {
  const answer = await call("POST", `organisations/${organisation}/invitations`, { email, roles });
  const { token } = (await answer.json()) as { token: string };
  // Browsers don't send the part after # to a server, so it can't end up in a log.
  return `${window.location.origin}/invitation#${token}`;
}

export async function previewInvitation(token: string): Promise<InvitationPreview> {
  return (await call("POST", "invitations/preview", { token })).json();
}

/** `person` is only needed when the invited address has no account yet. */
export async function acceptInvitation(
  token: string,
  person?: Pick<User, "name"> & { password: string },
): Promise<string> {
  const answer = await call("POST", "invitations/accept", { token, ...person });
  return ((await answer.json()) as { organisation_id: string }).organisation_id;
}
