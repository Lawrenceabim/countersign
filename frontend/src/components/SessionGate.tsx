import { type ReactNode, type SubmitEvent, useCallback, useEffect, useState } from "react";
import { currentUser, signIn, type User } from "../api/account";
import { type ApiError, asApiError } from "../api/client";
import { Copyright } from "./Copyright";
import { Field, FormMessage, primaryButton, quietButton } from "./form";
import { Logo } from "./Logo";

/** The page around a form for someone who isn't inside yet. */
export function Door({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(30rem,1fr)_1.2fr]">
      <div className="flex flex-col bg-umber px-[clamp(1.25rem,5vw,4rem)]">
        <header className="py-6 lg:py-8">
          <a href="/" aria-label="Countersign, start page">
            <Logo />
          </a>
        </header>
        <main className="my-auto w-full max-w-md pt-6 pb-20">{children}</main>
        <footer className="pb-8">
          <Copyright />
        </footer>
      </div>
      <div
        className="hidden bg-[url(/justice.jpg)] bg-cover bg-night bg-center lg:block"
        aria-hidden="true"
      />
    </div>
  );
}

export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <FormMessage>{message}</FormMessage>
      <button type="button" className={`mt-6 ${quietButton}`} onClick={onRetry}>
        Try again
      </button>
    </>
  );
}

/** Shows its content to someone who is signed in, and the sign-in form to everyone else. */
export function SessionGate({
  children,
}: {
  children: (user: User, onEnd: () => void) => ReactNode;
}) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    setError(undefined);
    currentUser().then(setUser, (reason) => setError(asApiError(reason).message));
  }, []);
  useEffect(load, [load]);
  const end = useCallback(() => setUser(null), []);

  useEffect(() => {
    if (user === null) document.title = "Sign in · Countersign";
  }, [user]);

  if (user) return children(user, end);
  return (
    <Door>
      {error ? (
        <LoadFailed message={error} onRetry={load} />
      ) : (
        user === null && (
          <SignInForm onSignIn={setUser}>
            Accounts are created by the people who run Countersign for your organisation. Without
            one, you can{" "}
            <a href="/demo" className="text-bone underline underline-offset-4">
              look around in the demo
            </a>
            .
          </SignInForm>
        )
      )}
    </Door>
  );
}

export function SignInForm({
  onSignIn,
  address = "",
  children,
}: {
  onSignIn: (user: User) => void;
  address?: string;
  children: ReactNode;
}) {
  const [email, setEmail] = useState(address);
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
      <p className="mt-4 text-stone">{children}</p>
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
