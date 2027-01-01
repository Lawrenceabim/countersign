import { Navigate, Route, Routes } from "react-router";
import { OrganisationLayout, SignedInLayout } from "../components/Layout";
import { AccountPage } from "./AccountPage";
import { AuditLogPage } from "./AuditLogPage";
import { InvitationPage } from "./InvitationPage";
import { MembersPage } from "./MembersPage";
import { NotFoundPage } from "./NotFoundPage";
import { OrganisationsPage } from "./OrganisationsPage";
import { StartPage } from "./StartPage";

/** Every address of the site. */
export function Pages() {
  return (
    <Routes>
      <Route index element={<StartPage />} />
      <Route path="invitation" element={<InvitationPage />} />
      <Route element={<SignedInLayout />}>
        <Route path="account" element={<AccountPage />} />
        <Route path="organisations" element={<OrganisationsPage />} />
        <Route path="organisations/:organisationId" element={<OrganisationLayout />}>
          <Route index element={<Navigate to="members" replace />} />
          <Route path="members" element={<MembersPage />} />
          <Route path="audit-log" element={<AuditLogPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
