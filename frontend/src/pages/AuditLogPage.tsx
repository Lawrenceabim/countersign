import { useEffect, useState } from "react";
import { type AuditEvent, actorName, auditEvents, describe } from "../api/audit";
import { FormMessage, quietButton } from "../components/form";
import { PageHeading } from "../components/PageHeading";
import { useOrganisation, useSignedIn } from "../components/signedIn";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "full" });
const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium" });
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The events come newest first, so events of one day are next to each other. */
function byDay(events: AuditEvent[]): [string, AuditEvent[]][] {
  const days = new Map<string, AuditEvent[]>();
  for (const event of events) {
    const name = day.format(new Date(event.created_at));
    days.set(name, [...(days.get(name) ?? []), event]);
  }
  return [...days];
}

export function AuditLogPage() {
  const { fail } = useSignedIn();
  const { id, name, allowed_actions } = useOrganisation();
  const may = allowed_actions.includes("read_audit_log");
  const [events, setEvents] = useState<AuditEvent[]>();
  const [hasOlder, setHasOlder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    if (!may) return;
    auditEvents(id).then(
      (page) => {
        setEvents(page.events);
        setHasOlder(page.has_older);
      },
      (reason) => setMessage(fail(reason).message),
    );
  }, [id, may, fail]);

  async function older() {
    setBusy(true);
    setMessage(undefined);
    try {
      const page = await auditEvents(id, events?.at(-1)?.id);
      setEvents((shown = []) => [...shown, ...page.events]);
      setHasOlder(page.has_older);
    } catch (reason) {
      setMessage(fail(reason).message);
    }
    setBusy(false);
  }

  return (
    <>
      <PageHeading above={name}>Audit log</PageHeading>
      <div className="mt-6">
        <FormMessage>{message}</FormMessage>
      </div>
      {!may && (
        <p className="max-w-[52ch] text-stone">
          Your role doesn’t include the audit log. An administrator can change that.
        </p>
      )}
      {events && (
        <div className="max-w-4xl">
          <p className="max-w-[60ch] text-stone">
            Who did what, newest first. Nobody can change or delete an entry here, not even an
            administrator. Times are for {zone}.
          </p>
          {byDay(events).map(([name, entries]) => (
            <section key={name} className="mt-12">
              <h2 className="text-2xl">{name}</h2>
              <ol className="mt-4 border-walnut border-t">
                {entries.map((event) => (
                  <Entry key={event.id} event={event} />
                ))}
              </ol>
            </section>
          ))}
          {hasOlder && (
            <button
              type="button"
              className={`mt-10 ${quietButton}`}
              disabled={busy}
              onClick={older}
            >
              {busy ? "Loading…" : "Show older entries"}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function Entry({ event }: { event: AuditEvent }) {
  return (
    <li className="grid gap-x-8 gap-y-1 border-walnut border-b py-4 sm:grid-cols-[6rem_1fr]">
      <time dateTime={event.created_at} className="text-stone tabular-nums">
        {time.format(new Date(event.created_at))}
      </time>
      <div className="min-w-0">
        <p className="break-words">
          <strong className="font-semibold">{actorName(event)}</strong> {describe(event)}
        </p>
        <details className="mt-1 text-[15px] text-stone">
          <summary className="inline-flex min-h-8 cursor-pointer items-center underline underline-offset-4">
            Details
          </summary>
          <dl className="mt-2 grid gap-x-6 gap-y-1 break-all sm:grid-cols-[8rem_1fr]">
            {event.actor && <Fact name="Done by" value={event.actor.email} />}
            {event.person && <Fact name="About" value={event.person.email} />}
            <Fact name="Event" value={event.event} />
            <Fact name="Record" value={event.record_id} />
            <Fact name="Request" value={event.request_id ?? "None, a command on the server"} />
          </dl>
        </details>
      </div>
    </li>
  );
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt>{name}</dt>
      <dd className="mb-2 text-bone sm:mb-0">{value}</dd>
    </>
  );
}
