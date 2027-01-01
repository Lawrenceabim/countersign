import { type SubmitEvent, useEffect, useState } from "react";
import { previewReset, resetPassword } from "../api/account";
import { type ApiError, asApiError } from "../api/client";
import { Field, FormMessage, PasswordField, primaryButton } from "../components/form";
import { Door, LoadFailed } from "../components/SessionGate";

const heading = "text-[clamp(2.4rem,4vw,3.4rem)]";
const unusable = (error?: ApiError) => error?.status === 404 || error?.fields.token !== undefined;

/** Where a reset link leads. The token is in the address after the #. */
export function ResetPasswordPage({ token = window.location.hash.slice(1) }: { token?: string }) {
  const [email, setEmail] = useState<string>();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt loads again.
  useEffect(() => {
    let current = true;
    document.title = "New password · Countersign";
    setError(undefined);
    previewReset(token).then(
      (found) => current && setEmail(found),
      (reason) => current && setError(asApiError(reason)),
    );
    return () => {
      current = false;
    };
  }, [token, attempt]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (reason) {
      setError(asApiError(reason));
      setBusy(false);
    }
  }

  if (done)
    return (
      <Door>
        <div role="status">
          <h1 className={heading}>Your new password is set</h1>
          <p className="mt-4 text-stone">You were signed out everywhere. Sign in with it now.</p>
        </div>
        <a href="/organisations" className={`mt-9 inline-block ${primaryButton}`}>
          Go to sign-in
        </a>
      </Door>
    );
  if (unusable(error))
    return (
      <Door>
        <h1 className={heading}>This link doesn’t work</h1>
        <p className="mt-4 text-stone">
          It has expired, was replaced or was already used. Ask the people who run Countersign for a
          new one.
        </p>
      </Door>
    );
  if (!email)
    return (
      <Door>
        {error && <LoadFailed message={error.message} onRetry={() => setAttempt(attempt + 1)} />}
      </Door>
    );
  return (
    <Door>
      <h1 className={heading}>Choose a new password</h1>
      <p className="mt-4 text-stone">
        This link works once. Afterwards you are signed out everywhere.
      </p>
      <form onSubmit={submit} className="mt-9 grid gap-6">
        <FormMessage>{error?.message}</FormMessage>
        <Field label="Email address" type="email" autoComplete="username" readOnly value={email} />
        <PasswordField
          label="New password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          hint="At least 12 characters. A few unrelated words work well."
          value={password}
          error={error?.fields.password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Saving…" : "Save the new password"}
        </button>
      </form>
    </Door>
  );
}
