import { type SubmitEvent, useState } from "react";
import { changePassword, endOtherSessions } from "../api/account";
import type { ApiError } from "../api/client";
import { Field, FormMessage, primaryButton, quietButton } from "../components/form";
import { PageHeading } from "../components/PageHeading";
import { useSignedIn } from "../components/signedIn";

export function AccountPage() {
  const { user, fail } = useSignedIn();
  const [message, setMessage] = useState<string>();

  return (
    <>
      <PageHeading above={user.name}>Your account</PageHeading>
      <p className="mt-3 text-lg text-stone">{user.email}</p>
      {user.is_demo && <p className="mt-6">Every visitor of the demo shares this account.</p>}
      <div className="mt-6">
        <FormMessage>{message}</FormMessage>
      </div>

      <div hidden={user.is_demo} className="mt-8 grid gap-14 lg:grid-cols-2 lg:gap-20">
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
    </>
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
