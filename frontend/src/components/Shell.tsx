import { type ReactNode, useEffect, useState } from "react";
import { signOut } from "../api/account";
import { asApiError } from "../api/client";
import { FormMessage } from "./form";
import { Logo } from "./Logo";

/** The frame of every page for someone who is signed in. */
export function Shell({
  title,
  onEnd,
  children,
}: {
  title: string;
  onEnd: () => void;
  children: ReactNode;
}) {
  const [error, setError] = useState<string>();
  useEffect(() => {
    document.title = `${title} · Countersign`;
  }, [title]);

  return (
    <div className="min-h-svh bg-umber">
      <header className="border-walnut border-b bg-night">
        <div className="gutter flex flex-wrap items-center gap-x-5 gap-y-3 sm:gap-x-8 py-5">
          <a href="/" aria-label="Countersign, start page">
            <Logo />
          </a>
          <a
            href="/account"
            className="ml-auto inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
          >
            Account
          </a>
          <button
            type="button"
            className="inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
            onClick={() =>
              signOut().then(onEnd, (reason) => {
                const failure = asApiError(reason);
                if (failure.status === 401) onEnd();
                else setError(failure.message);
              })
            }
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="gutter py-12 lg:py-16">
        <FormMessage>{error}</FormMessage>
        {children}
      </main>
    </div>
  );
}
