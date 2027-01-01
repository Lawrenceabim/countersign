import { call } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type Role = Schemas["Role"];
export type Organisation = Schemas["Organisation"];
export type Member = Schemas["Member"];
export type Invitation = Schemas["Invitation"];
export type InvitationPreview = Schemas["Preview"];

export const ROLES = {
  contributor: ["Contributor", "Registers AI systems and looks after the ones assigned to them."],
  reviewer: ["Reviewer", "Checks systems, safeguards and evidence."],
  approver: ["Approver", "Decides whether a system may be used."],
  auditor: ["Auditor", "Reads everything and changes nothing. Can’t have another role."],
  admin: ["Administrator", "Manages members. Can’t approve systems."],
} as const satisfies Record<Role, readonly [name: string, what: string]>;
export const ALL_ROLES = Object.keys(ROLES) as Role[];
export const roleNames = (roles: Role[]) => roles.map((role) => ROLES[role][0]).join(", ");

const ONE = "/api/v1/organisations/{organisation_id}" as const;

export const myOrganisations = () => call("get", "/api/v1/organisations");
export const members = (organisation_id: string) =>
  call("get", `${ONE}/members`, { ids: { organisation_id } });
export const invitations = (organisation_id: string) =>
  call("get", `${ONE}/invitations`, { ids: { organisation_id } });

export const changeRoles = (organisation_id: string, member_id: string, roles: Role[]) =>
  call("patch", `${ONE}/members/{member_id}`, {
    ids: { organisation_id, member_id },
    body: { roles },
  });
export const removeMember = (organisation_id: string, member_id: string) =>
  call("delete", `${ONE}/members/{member_id}`, { ids: { organisation_id, member_id } });
export const withdraw = (organisation_id: string, invitation_id: string) =>
  call("delete", `${ONE}/invitations/{invitation_id}`, { ids: { organisation_id, invitation_id } });

/** Returns the link for the invited person. It can't be shown again later. */
export async function invite(organisation_id: string, email: string, roles: Role[]) {
  const { token } = await call("post", `${ONE}/invitations`, {
    ids: { organisation_id },
    body: { email, roles },
  });
  // Browsers don't send the part after # to a server, so it can't end up in a log.
  return `${window.location.origin}/invitation#${token}`;
}

export const previewInvitation = (token: string) =>
  call("post", "/api/v1/invitations/preview", { body: { token } });

/** `person` is only needed when the invited address has no account yet. */
export const acceptInvitation = async (
  token: string,
  person?: { name: string; password: string },
) =>
  (await call("post", "/api/v1/invitations/accept", { body: { token, ...person } }))
    .organisation_id;
