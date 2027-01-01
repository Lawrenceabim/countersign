import { Link, Navigate } from "react-router";
import { roleNames } from "../api/organisations";
import { Notice } from "../components/Layout";
import { PageHeading } from "../components/PageHeading";
import { useSignedIn } from "../components/signedIn";

/** Where people arrive after signing in. Most belong to one organisation and go straight there. */
export function OrganisationsPage() {
  const { organisations } = useSignedIn();
  const [first, second] = organisations;
  if (!first)
    return (
      <Notice title="No organisation yet">
        Ask an administrator of your organisation for an invitation link. It brings you straight to
        the right place.
      </Notice>
    );
  if (!second) return <Navigate to={`/organisations/${first.id}`} replace />;
  return (
    <>
      <PageHeading>Your organisations</PageHeading>
      <ul className="mt-8 max-w-3xl border-walnut border-t">
        {organisations.map((one) => (
          <li key={one.id} className="border-walnut border-b">
            <Link to={`/organisations/${one.id}`} className="block py-4 hover:bg-walnut/40">
              <span className="block font-semibold text-lg underline underline-offset-4">
                {one.name}
              </span>
              <span className="text-stone">{roleNames(one.roles)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
