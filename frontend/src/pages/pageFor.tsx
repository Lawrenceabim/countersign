import type { ReactNode } from "react";
import { AccountPage } from "./AccountPage";
import { AuditLogPage } from "./AuditLogPage";
import { InvitationPage } from "./InvitationPage";
import { MembersPage } from "./MembersPage";
import { StartPage } from "./StartPage";

/** Which page an address shows. A router library can wait until pages lead to each other a lot. */
export function pageFor(path: string): ReactNode {
  const [first, id, last, ...rest] = path.split("/").filter(Boolean);
  if (first === "account" && !id) return <AccountPage />;
  if (first === "invitation" && !id) return <InvitationPage />;
  if (first === "organisations" && id && last === "members" && rest.length === 0)
    return <MembersPage organisationId={id} />;
  if (first === "organisations" && id && last === "audit-log" && rest.length === 0)
    return <AuditLogPage organisationId={id} />;
  return <StartPage />;
}
