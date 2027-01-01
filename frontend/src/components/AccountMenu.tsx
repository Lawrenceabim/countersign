import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { signOut, type User } from "../api/account";
import { asApiError } from "../api/client";
import type { Organisation } from "../api/organisations";
import { FormMessage } from "./form";

const entry =
  "flex min-h-11 w-full items-center gap-3 px-5 text-left -outline-offset-2 hover:bg-walnut aria-[current]:font-semibold";

/**
 * Who is signed in, and where. It is a button that shows a list of links, and not an ARIA menu:
 * those need arrow keys, which nobody expects on links.
 */
export function AccountMenu({
  user,
  organisations,
  current,
  onEnd,
}: {
  user: User;
  organisations: Organisation[];
  current: Organisation | undefined;
  onEnd: () => void;
}) {
  const [error, setError] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useId();
  const { key } = useLocation();

  // It remembers on which page it was opened, so it is closed on every other one.
  const [openOn, setOpenOn] = useState<string>();
  const open = openOn === key;
  const close = useCallback(() => setOpenOn(undefined), []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  return (
    <div ref={box} className="relative min-w-0 flex-1 md:ml-auto md:flex-none">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={list}
        onClick={() => (open ? close() : setOpenOn(key))}
        className="ml-auto flex min-h-12 max-w-full items-center gap-3 text-left md:max-w-80"
      >
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-semibold">{user.name}</span>
          {current && <span className="block truncate text-[15px] text-stone">{current.name}</span>}
        </span>
        <svg
          viewBox="0 0 12 8"
          className={`w-3 shrink-0 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>
      <div
        id={list}
        hidden={!open}
        className="absolute right-0 z-10 mt-1 w-72 max-w-[calc(100vw-2.5rem)] border border-walnut bg-night py-2 shadow-black/50 shadow-xl"
      >
        {organisations.length > 0 && (
          <>
            <p className="px-5 pt-2 pb-1 text-[15px] text-stone">
              {organisations.length > 1 ? "Switch organisation" : "Organisation"}
            </p>
            <ul className="mb-2 border-walnut border-b pb-2">
              {organisations.map((one) => (
                <li key={one.id}>
                  <Link
                    to={`/organisations/${one.id}`}
                    aria-current={one.id === current?.id || undefined}
                    className={entry}
                  >
                    <span className="min-w-0 break-words py-2">{one.name}</span>
                    {one.id === current?.id && (
                      <svg
                        viewBox="0 0 14 11"
                        className="ml-auto w-3.5 shrink-0"
                        aria-hidden="true"
                      >
                        <path
                          d="M1 5.5l4 4 8-8"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                      </svg>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <NavLink to="/account" className={entry}>
          Your account
        </NavLink>
        <button
          type="button"
          className={entry}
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
        <div className="px-5 not-has-[:empty]:py-2">
          <FormMessage>{error}</FormMessage>
        </div>
      </div>
    </div>
  );
}
