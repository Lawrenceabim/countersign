import { type SubmitEvent, useCallback, useEffect, useState } from "react";
import {
  ApiError,
  changePassword,
  currentUser,
  endOtherSessions,
  signIn,
  signOut,
  type User,
} from "../api/account";
import { Field, FormMessage, primaryButton, quietButton } from "../components/form";
import { Logo } from "../components/Logo";

const FAILED = new ApiError(0, "Something went wrong. Try again.");
const asApiError = (error: unknown) => (error instanceof ApiError ? error : FAILED);

/** Shows the sign-in form or the account, depending on the session. */
export function AccountPage() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    setError(undefined);
    currentUser().then(setUser, (reason) => setError(asApiError(reason).message));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    document.title = user ? "Your account · Countersign" : "Sign in · Countersign";
  }, [user]);

  if (user) return <Account user={user} onEnd={() => setUser(null)} />;
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(30rem,1fr)_1.2fr]">
      <div className="flex flex-col bg-umber px-[clamp(1.25rem,5vw,4rem)]">
        <header className="py-6 lg:py-8">
          <a href="/" aria-label="Countersign, start page">
            <Logo />
          </a>
        </header>
        <main className="my-auto w-full max-w-md pt-6 pb-20">
          {error ? (
            <>
              <FormMessage>{error}</FormMessage>
              <button type="button" className={`mt-6 ${quietButton}`} onClick={load}>
                Try again
              </button>
            </>
          ) : (
            user === null && <SignInForm onSignIn={setUser} />
          )}
        </main>
      </div>
      <div
        className="hidden bg-[url(/justice.jpg)] bg-cover bg-night bg-center lg:block"
        aria-hidden="true"
      />
    </div>
  );
}

function SignInForm({ onSignIn }: { onSignIn: (user: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onSignIn(await signIn(email, password));
    } catch (reason) {
      setError(asApiError(reason));
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-[clamp(2.4rem,4vw,3.4rem)]">Sign in</h1>
      <p className="mt-4 text-stone">
        Accounts are created by the people who run Countersign for your organisation.
      </p>
      <form onSubmit={submit} className="mt-9 grid gap-6">
        <FormMessage>{error?.message}</FormMessage>
        <Field
          label="Email address"
          type="email"
          autoComplete="username"
          required
          value={email}
          error={error?.fields.email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          value={password}
          error={error?.fields.password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </>
  );
}

function Account({ user, onEnd }: { user: User; onEnd: () => void }) {
  const [message, setMessage] = useState<string>();

  /** A session can end while the page is open. Then the sign-in form is the right answer. */
  const fail = (reason: unknown) => {
    const error = asApiError(reason);
    if (error.status === 401) onEnd();
    return error;
  };

  return (
    <div className="min-h-svh bg-umber">
      <header className="border-walnut border-b bg-night">
        <div className="gutter flex items-center justify-between gap-4 py-5">
          <a href="/" aria-label="Countersign, start page">
            <Logo />
          </a>
          <button
            type="button"
            className={quietButton}
            onClick={() => signOut().then(onEnd, (reason) => setMessage(fail(reason).message))}
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="gutter py-12 lg:py-16">
        <h1 className="text-[clamp(2.2rem,4vw,3.2rem)]">{user.name}</h1>
        <p className="mt-3 text-lg text-stone">{user.email}</p>
        <div className="mt-6">
          <FormMessage>{message}</FormMessage>
        </div>
        <div className="mt-10 grid gap-14 lg:grid-cols-2 lg:gap-20">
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
      </main>
    </div>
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
