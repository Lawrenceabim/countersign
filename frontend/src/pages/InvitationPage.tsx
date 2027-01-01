import { type SubmitEvent, useEffect, useState } from "react";
import { currentUser, signOut, type User } from "../api/account";
import { type ApiError, asApiError } from "../api/client";
import {
  acceptInvitation,
  type InvitationPreview,
  previewInvitation,
  roleNames,
} from "../api/organisations";
import { Field, FormMessage, primaryButton, quietButton } from "../components/form";
import { Door, LoadFailed, SignInForm } from "../components/SessionGate";

const open = (organisation: string) =>
  window.location.assign(`/organisations/${organisation}/overview`);

/** Where an invitation link leads. The token is in the address after the #. */
export function InvitationPage({
  token = window.location.hash.slice(1),
  onJoined = open,
}: {
  token?: string;
  onJoined?: (organisation: string) => void;
}) {
  const [offer, setOffer] = useState<InvitationPreview>();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<ApiError>();

  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt loads again.
  useEffect(() => {
    let current = true;
    document.title = "Invitation · Countersign";
    setError(undefined);
    // One after the other: the first answer brings the cookie that the second request needs.
    currentUser()
      .then(async (who) => {
        const found = await previewInvitation(token);
        if (!current) return;
        setUser(who);
        setOffer(found);
      })
      .catch((reason) => current && setError(asApiError(reason)));
    return () => {
      current = false;
    };
  }, [token, attempt]);

  if (error?.status === 404 || error?.status === 400)
    return (
      <Door>
        <h1 className="text-[clamp(2.4rem,4vw,3.4rem)]">This link doesn’t work</h1>
        <p className="mt-4 text-stone">
          The invitation has expired, was withdrawn or was already used. Ask for a new one.
        </p>
      </Door>
    );
  if (error)
    return (
      <Door>
        <LoadFailed message={error.message} onRetry={() => setAttempt(attempt + 1)} />
      </Door>
    );
  if (!offer) return <Door>{null}</Door>;

  const what = `${offer.organisation} invites you as: ${roleNames(offer.roles)}.`;
  if (!user && offer.has_account)
    return (
      <Door>
        <SignInForm address={offer.email} onSignIn={setUser}>
          {what} You already have an account, so sign in to join.
        </SignInForm>
      </Door>
    );
  return (
    <Door>
      <h1 className="text-[clamp(2.4rem,4vw,3.4rem)]">Join {offer.organisation}</h1>
      <p className="mt-4 text-stone">{what}</p>
      {user && user.email !== offer.email ? (
        <WrongPerson user={user} email={offer.email} onSignedOut={() => setUser(null)} />
      ) : (
        <JoinForm token={token} email={offer.email} user={user} onJoined={onJoined} />
      )}
    </Door>
  );
}

function WrongPerson({
  user,
  email,
  onSignedOut,
}: {
  user: User;
  email: string;
  onSignedOut: () => void;
}) {
  const [error, setError] = useState<string>();
  return (
    <div className="mt-8 grid justify-items-start gap-6">
      <p>
        This invitation is for {email}, but you are signed in as {user.email}.
      </p>
      <FormMessage>{error}</FormMessage>
      <button
        type="button"
        className={quietButton}
        onClick={() =>
          signOut().then(onSignedOut, (reason) => setError(asApiError(reason).message))
        }
      >
        Sign out
      </button>
    </div>
  );
}

function JoinForm({
  token,
  email,
  user,
  onJoined,
}: {
  token: string;
  email: string;
  user: User | null;
  onJoined: (organisation: string) => void;
}) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onJoined(await acceptInvitation(token, user ? undefined : { name, password }));
    } catch (reason) {
      setError(asApiError(reason));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-9 grid gap-6">
      <FormMessage>{error?.message}</FormMessage>
      {user ? (
        <p>You are signed in as {email}.</p>
      ) : (
        <>
          <Field
            label="Email address"
            type="email"
            autoComplete="username"
            readOnly
            value={email}
          />
          <Field
            label="Your name"
            autoComplete="name"
            required
            maxLength={120}
            value={name}
            error={error?.fields.name}
            onChange={(event) => setName(event.target.value)}
          />
          <Field
            label="Choose a password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            hint="At least 12 characters. A few unrelated words work well."
            value={password}
            error={error?.fields.password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </>
      )}
      <button type="submit" disabled={busy} className={primaryButton}>
        {busy ? "Joining…" : "Join"}
      </button>
    </form>
  );
}
