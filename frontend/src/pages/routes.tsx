import { Navigate, Route, Routes } from "react-router";
import { OrganisationLayout, SignedInLayout } from "../components/Layout";
import { AccountPage } from "./AccountPage";
import { AuditLogPage } from "./AuditLogPage";
import { DecisionPage } from "./DecisionPage";
import { DemoPage } from "./DemoPage";
import { InvitationPage } from "./InvitationPage";
import { MembersPage } from "./MembersPage";
import { NotFoundPage } from "./NotFoundPage";
import { OrganisationsPage } from "./OrganisationsPage";
import { OverviewPage } from "./OverviewPage";
import { RegisterSystemPage } from "./RegisterSystemPage";
import { ResetPasswordPage } from "./ResetPasswordPage";
import { ReviewPage } from "./ReviewPage";
import { ReviewsPage } from "./ReviewsPage";
import { StartPage } from "./StartPage";
import { SystemPage } from "./SystemPage";
import { SystemsPage } from "./SystemsPage";

/** Every address of the site. */
export function Pages() {
  return (
    <Routes>
      <Route index element={<StartPage />} />
      <Route path="demo" element={<DemoPage />} />
      <Route path="invitation" element={<InvitationPage />} />
      <Route path="reset-password" element={<ResetPasswordPage />} />
      <Route element={<SignedInLayout />}>
        <Route path="account" element={<AccountPage />} />
        <Route path="organisations" element={<OrganisationsPage />} />
        <Route path="organisations/:organisationId" element={<OrganisationLayout />}>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route path="systems" element={<SystemsPage />} />
          <Route path="systems/new" element={<RegisterSystemPage />} />
          <Route path="systems/:systemId" element={<SystemPage />} />
          <Route path="reviews" element={<ReviewsPage />} />
          <Route path="reviews/:reviewId" element={<ReviewPage />} />
          <Route path="reviews/:reviewId/decision" element={<DecisionPage />} />
          <Route path="members" element={<MembersPage />} />
          <Route path="audit-log" element={<AuditLogPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
