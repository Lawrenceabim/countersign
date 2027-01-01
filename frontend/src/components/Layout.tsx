import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useMatch, useParams } from "react-router";
import type { User } from "../api/account";
import { asApiError } from "../api/client";
import { myOrganisations, type Organisation } from "../api/organisations";
import { AccountMenu } from "./AccountMenu";
import { Copyright } from "./Copyright";
import { Logo } from "./Logo";
import { PageHeading } from "./PageHeading";
import { LoadFailed, SessionGate } from "./SessionGate";
import { OrganisationContext, SignedInContext, useSignedIn } from "./signedIn";

/** The pages of an organisation, in the order of the menu, and who may see them. */
const PAGES: { name: string; address: string; needs: Organisation["allowed_actions"][number] }[] = [
  { name: "AI systems", address: "systems", needs: "view" },
  { name: "Reviews", address: "reviews", needs: "view" },
  { name: "Members", address: "members", needs: "view" },
  { name: "Audit log", address: "audit-log", needs: "read_audit_log" },
];

/** The frame of every page for someone who is signed in. It stays while the pages change. */
export function SignedInLayout() {
  return <SessionGate>{(user, end) => <Frame key={user.id} user={user} end={end} />}</SessionGate>;
}

function Frame({ user, end }: { user: User; end: () => void }) {
  const [organisations, setOrganisations] = useState<Organisation[]>();
  const [error, setError] = useState<string>();

  const reload = useCallback(async () => {
    setError(undefined);
    try {
      setOrganisations(await myOrganisations());
    } catch (reason) {
      const failure = asApiError(reason);
      if (failure.status === 401) end();
      else setError(failure.message);
    }
  }, [end]);
  useEffect(() => {
    reload();
  }, [reload]);

  const fail = useCallback(
    (reason: unknown) => {
      const failure = asApiError(reason);
      if (failure.status === 401) end();
      // Somebody may have changed this person's roles, so the menu could be out of date.
      if (failure.status === 403 || failure.status === 404) reload();
      return failure;
    },
    [end, reload],
  );
  const signedIn = useMemo(
    () => organisations && { user, organisations, reload, end, fail },
    [user, organisations, reload, end, fail],
  );
  const id = useMatch("/organisations/:id/*")?.params.id;
  const current = organisations?.find((one) => one.id === id);

  return (
    <div className="flex min-h-svh flex-col bg-umber">
      <a
        href="#content"
        className="absolute top-2 left-2 z-20 -translate-y-20 bg-bone px-4 py-3 font-semibold text-ink focus:translate-y-0"
      >
        Skip to the content
      </a>
      <header className="border-walnut border-b bg-night">
        <div className="gutter flex flex-wrap items-center gap-x-5 md:gap-x-10">
          <a href="/" aria-label="Countersign, start page" className="py-4">
            <Logo />
          </a>
          {current && (
            <nav
              aria-label={current.name}
              className="order-last flex w-full gap-4 overflow-x-auto text-[15px] md:order-none md:w-auto md:gap-7 md:text-base"
            >
              {PAGES.filter((page) => current.allowed_actions.includes(page.needs)).map((page) => (
                <NavLink
                  key={page.address}
                  to={`/organisations/${current.id}/${page.address}`}
                  className="inline-flex min-h-12 shrink-0 items-center border-transparent border-b-2 font-semibold text-stone -outline-offset-2 hover:text-bone aria-[current]:border-bone aria-[current]:text-bone md:min-h-20"
                >
                  {page.name}
                </NavLink>
              ))}
            </nav>
          )}
          <AccountMenu
            user={user}
            organisations={organisations ?? []}
            current={current}
            onEnd={end}
          />
        </div>
      </header>
      <main id="content" tabIndex={-1} className="gutter grow py-10 outline-none lg:py-14">
        {signedIn ? (
          <SignedInContext value={signedIn}>
            <Outlet />
          </SignedInContext>
        ) : (
          error && <LoadFailed message={error} onRetry={reload} />
        )}
      </main>
      <footer className="gutter py-8">
        <Copyright />
      </footer>
    </div>
  );
}

/** Finds the organisation in the address and gives it to the pages inside. */
export function OrganisationLayout() {
  const { organisations } = useSignedIn();
  const { organisationId } = useParams();
  const organisation = organisations.find((one) => one.id === organisationId);
  if (!organisation)
    return (
      <Notice title="Not found">This organisation doesn’t exist, or you don’t belong to it.</Notice>
    );
  return (
    // A new key starts the page afresh, so nothing of the previous organisation stays visible.
    <OrganisationContext key={organisation.id} value={organisation}>
      <Outlet />
    </OrganisationContext>
  );
}

export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <PageHeading>{title}</PageHeading>
      <p className="mt-4 max-w-[52ch] text-stone">{children}</p>
    </>
  );
}
