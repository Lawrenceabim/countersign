import { type SubmitEvent, useCallback, useEffect, useState } from "react";
import { type ApiError, asApiError } from "../api/client";
import {
  changeRoles,
  type Invitation,
  invitations,
  invite,
  type Member,
  members,
  myOrganisations,
  type Organisation,
  type Role,
  removeMember,
  roleNames,
  withdraw,
} from "../api/organisations";
import { Field, FormMessage, primaryButton, quietButton } from "../components/form";
import { RolePicker } from "../components/RolePicker";
import { SessionGate } from "../components/SessionGate";
import { Shell } from "../components/Shell";

type Data = { organisation: Organisation; people: Member[]; pending: Invitation[] };

async function load(id: string): Promise<Data | null> {
  const organisation = (await myOrganisations()).find((one) => one.id === id);
  if (!organisation) return null;
  const mayInvite = organisation.allowed_actions.includes("manage_members");
  const [people, pending] = await Promise.all([members(id), mayInvite ? invitations(id) : []]);
  return { organisation, people, pending };
}

export function MembersPage({ organisationId }: { organisationId: string }) {
  return <SessionGate>{(_, onEnd) => <Members id={organisationId} onEnd={onEnd} />}</SessionGate>;
}

function Members({ id, onEnd }: { id: string; onEnd: () => void }) {
  const [data, setData] = useState<Data | null>();
  const [message, setMessage] = useState<string>();
  const manages = data?.organisation.allowed_actions.includes("manage_members") ?? false;

  const fail = useCallback(
    (reason: unknown) => {
      const error = asApiError(reason);
      if (error.status === 401) onEnd();
      return error;
    },
    [onEnd],
  );
  const reload = useCallback(
    () => load(id).then(setData, (reason) => setMessage(fail(reason).message)),
    [id, fail],
  );
  useEffect(() => {
    reload();
  }, [reload]);

  /** Runs a change, says what happened and shows the new state. */
  async function change(work: Promise<void>, done: string) {
    try {
      await work;
      setMessage(done);
      await reload();
    } catch (reason) {
      setMessage(fail(reason).message);
    }
  }

  return (
    <Shell title="Members" onEnd={onEnd}>
      {data === null ? (
        <>
          <h1 className="text-[clamp(2.2rem,4vw,3.2rem)]">Not found</h1>
          <p className="mt-4 max-w-[52ch] text-stone">
            This organisation doesn’t exist, or you don’t belong to it.
          </p>
        </>
      ) : (
        <>
          <p className="text-lg text-stone">{data?.organisation.name}</p>
          <h1 className="mt-1 text-[clamp(2.2rem,4vw,3.2rem)]">Members</h1>
          <div className="mt-6">
            <FormMessage>{message}</FormMessage>
          </div>
          <div
            className={`mt-8 grid gap-14 ${manages ? "lg:grid-cols-[1.5fr_1fr] lg:gap-20" : "max-w-3xl"}`}
          >
            <div>
              <ul className="border-walnut border-t" aria-label="Members">
                {data?.people.map((member) => (
                  <MemberRow
                    key={member.id}
                    member={member}
                    manages={manages}
                    onRoles={(roles) =>
                      change(changeRoles(id, member.id, roles), `Changed ${member.name}’s roles.`)
                    }
                    onRemove={() =>
                      member.is_you
                        ? removeMember(id, member.id).then(
                            () => window.location.assign("/account"),
                            (reason) => setMessage(fail(reason).message),
                          )
                        : change(removeMember(id, member.id), `Removed ${member.name}.`)
                    }
                  />
                ))}
              </ul>
              {data && data.pending.length > 0 && (
                <>
                  <h2 className="mt-14 text-3xl">Waiting to join</h2>
                  <ul className="mt-5 border-walnut border-t" aria-label="Waiting to join">
                    {data.pending.map((invitation) => (
                      <PendingRow
                        key={invitation.id}
                        invitation={invitation}
                        onWithdraw={() =>
                          change(
                            withdraw(id, invitation.id),
                            `Withdrew the invitation for ${invitation.email}.`,
                          )
                        }
                      />
                    ))}
                  </ul>
                </>
              )}
            </div>
            {manages && <InviteForm id={id} fail={fail} onInvited={reload} />}
          </div>
        </>
      )}
    </Shell>
  );
}

const linkButton =
  "inline-flex min-h-11 items-center font-semibold underline underline-offset-4 disabled:opacity-60";

function MemberRow({
  member,
  manages,
  onRoles,
  onRemove,
}: {
  member: Member;
  manages: boolean;
  onRoles: (roles: Role[]) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [open, setOpen] = useState<"roles" | "remove">();
  const [roles, setRoles] = useState(member.roles);
  const verb = member.is_you ? "Leave" : "Remove";

  return (
    <li className="border-walnut border-b py-5">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
        <div className="min-w-0">
          <p className="font-semibold text-lg">
            {member.name}
            {member.is_you && <span className="font-normal text-stone"> (you)</span>}
          </p>
          <p className="break-words text-stone">{member.email}</p>
          <p className="mt-1">{roleNames(member.roles)}</p>
        </div>
        <div className="flex gap-6">
          {manages && !member.is_you && (
            <button
              type="button"
              className={linkButton}
              aria-expanded={open === "roles"}
              onClick={() => {
                setRoles(member.roles);
                setOpen(open === "roles" ? undefined : "roles");
              }}
            >
              Change roles <span className="sr-only">of {member.name}</span>
            </button>
          )}
          {(manages || member.is_you) && (
            <button
              type="button"
              className={linkButton}
              aria-expanded={open === "remove"}
              onClick={() => setOpen(open === "remove" ? undefined : "remove")}
            >
              {verb}
              {!member.is_you && " "}
              {!member.is_you && <span className="sr-only">{member.name}</span>}
            </button>
          )}
        </div>
      </div>
      {open === "roles" && (
        <form
          className="mt-4 bg-night p-5"
          onSubmit={(event) => {
            event.preventDefault();
            onRoles(roles).then(() => setOpen(undefined));
          }}
        >
          <RolePicker roles={roles} onChange={setRoles} />
          <button type="submit" className={`mt-4 ${primaryButton}`} disabled={roles.length === 0}>
            Save roles
          </button>
        </form>
      )}
      {open === "remove" && (
        <div className="mt-4 bg-night p-5">
          <p>
            {member.is_you
              ? "You lose access at once, and need a new invitation to come back."
              : `${member.name} loses access at once. Their account stays.`}
          </p>
          <button
            type="button"
            className={`mt-4 ${primaryButton}`}
            onClick={() => onRemove().then(() => setOpen(undefined))}
          >
            {member.is_you ? "Leave this organisation" : `Remove ${member.name}`}
          </button>
        </div>
      )}
    </li>
  );
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });

function PendingRow({
  invitation,
  onWithdraw,
}: {
  invitation: Invitation;
  onWithdraw: () => void;
}) {
  const until = new Date(invitation.expires_at);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-walnut border-b py-4">
      <div className="min-w-0">
        <p className="break-words font-semibold">{invitation.email}</p>
        <p>{roleNames(invitation.roles)}</p>
        <p className="text-[15px] text-stone">
          {until > new Date()
            ? `The link works until ${day.format(until)}`
            : "The link has expired"}
        </p>
      </div>
      <button type="button" className={linkButton} onClick={onWithdraw}>
        Withdraw <span className="sr-only">the invitation for {invitation.email}</span>
      </button>
    </li>
  );
}

function InviteForm({
  id,
  fail,
  onInvited,
}: {
  id: string;
  fail: (reason: unknown) => ApiError;
  onInvited: () => void;
}) {
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<Role[]>(["contributor"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [link, setLink] = useState<{ url: string; email: string }>();
  const [copied, setCopied] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    setLink(undefined);
    setCopied(false);
    try {
      setLink({ url: await invite(id, email, roles), email });
      setEmail("");
      setRoles(["contributor"]);
      onInvited();
    } catch (reason) {
      setError(fail(reason));
    }
    setBusy(false);
  }

  return (
    <section>
      <h2 className="text-3xl">Invite someone</h2>
      <form onSubmit={submit} className="mt-6 grid gap-6">
        <FormMessage>{error?.message}</FormMessage>
        <Field
          label="Email address"
          type="email"
          autoComplete="off"
          required
          value={email}
          error={error?.fields.email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <RolePicker roles={roles} onChange={setRoles} />
        <button
          type="submit"
          className={`justify-self-start ${primaryButton}`}
          disabled={busy || roles.length === 0}
        >
          Create invitation link
        </button>
      </form>
      <div role="status">
        {link && (
          <div className="mt-8 bg-night p-5">
            <p>
              Send this link to {link.email} yourself. It works once, for 7 days, and you can’t see
              it again after you leave this page.
            </p>
            <p className="mt-4 select-all break-all font-medium">{link.url}</p>
            <button
              type="button"
              className={`mt-4 ${quietButton}`}
              onClick={() => navigator.clipboard.writeText(link.url).then(() => setCopied(true))}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
