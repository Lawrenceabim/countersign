import { type SubmitEvent, useEffect, useState } from "react";
import { changePassword, endOtherSessions, type User } from "../api/account";
import { type ApiError, asApiError } from "../api/client";
import { myOrganisations, type Organisation, roleNames } from "../api/organisations";
import { Field, FormMessage, primaryButton, quietButton } from "../components/form";
import { SessionGate } from "../components/SessionGate";
import { Shell } from "../components/Shell";

export function AccountPage() {
  return <SessionGate>{(user, onEnd) => <Account user={user} onEnd={onEnd} />}</SessionGate>;
}

function Account({ user, onEnd }: { user: User; onEnd: () => void }) {
  const [message, setMessage] = useState<string>();
  const [organisations, setOrganisations] = useState<Organisation[]>();

  /** A session can end while the page is open. Then the sign-in form is the right answer. */
  const fail = (reason: unknown) => {
    const error = asApiError(reason);
    if (error.status === 401) onEnd();
    return error;
  };

  useEffect(() => {
    myOrganisations().then(setOrganisations, (reason) => {
      const error = asApiError(reason);
      if (error.status === 401) onEnd();
      else setMessage(error.message);
    });
  }, [onEnd]);

  return (
    <Shell title="Your account" onEnd={onEnd}>
      <h1 className="text-[clamp(2.2rem,4vw,3.2rem)]">{user.name}</h1>
      <p className="mt-3 text-lg text-stone">{user.email}</p>
      <div className="mt-6">
        <FormMessage>{message}</FormMessage>
      </div>

      <section className="mt-10">
        <h2 className="text-3xl">Your organisations</h2>
        {organisations?.length === 0 && (
          <p className="mt-4 max-w-[52ch] text-stone">
            You don’t belong to one yet. Ask an administrator of your organisation for an
            invitation.
          </p>
        )}
        <ul className="mt-5 max-w-3xl border-walnut border-t">
          {organisations?.map((organisation) => (
            <li
              key={organisation.id}
              className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1 border-walnut border-b py-4"
            >
              <div>
                <p className="font-semibold text-lg">{organisation.name}</p>
                <p className="text-stone">{roleNames(organisation.roles)}</p>
              </div>
              <a
                href={`/organisations/${organisation.id}/members`}
                className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
              >
                Members <span className="sr-only">of {organisation.name}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-14 grid gap-14 lg:grid-cols-2 lg:gap-20">
        <PasswordForm fail={fail} />
        <section>
          <h2 className="text-3xl">Other devices</h2>
          <p className="mt-4 max-w-[46ch] text-stone">
            Signed in on a computer you no longer have? This ends every session except this one. A
            session also ends by itself after an hour without use, and 12 hours after sign-in.
          </p>
          <button
            type="button"
            className={`mt-6 ${quietButton}`}
            onClick={() =>
              endOtherSessions().then(
                (ended) =>
                  setMessage(
                    ended === 0
                      ? "You weren’t signed in anywhere else."
                      : `Signed out of ${ended} other session${ended === 1 ? "" : "s"}.`,
                  ),
                (reason) => setMessage(fail(reason).message),
              )
            }
          >
            Sign out everywhere else
          </button>
        </section>
      </div>
    </Shell>
  );
}

function PasswordForm({ fail }: { fail: (reason: unknown) => ApiError }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setDone(false);
    setError(undefined);
    try {
      await changePassword(current, next);
      setDone(true);
      setCurrent("");
      setNext("");
    } catch (reason) {
      setError(fail(reason));
    }
    setBusy(false);
  }

  return (
    <section>
      <h2 className="text-3xl">Change your password</h2>
      <form onSubmit={submit} className="mt-6 grid max-w-md gap-6">
        <FormMessage>
          {done ? "Password changed. Your other sessions were signed out." : error?.message}
        </FormMessage>
        <Field
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          value={current}
          error={error?.fields.current_password}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          hint="At least 12 characters. A few unrelated words work well."
          value={next}
          error={error?.fields.new_password}
          onChange={(event) => setNext(event.target.value)}
        />
        <button type="submit" disabled={busy} className={`${primaryButton} justify-self-start`}>
          {busy ? "Changing…" : "Change password"}
        </button>
      </form>
    </section>
  );
}
