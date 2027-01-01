import { type SubmitEvent, useEffect, useState } from "react";
import {
  type AuditEvent,
  actorName,
  auditEvents,
  describe,
  KINDS,
  type Kind,
  NO_SEARCH,
  type Search,
} from "../api/audit";
import {
  Field,
  FormMessage,
  linkButton,
  primaryButton,
  quietButton,
  Select,
} from "../components/form";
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
  // What the entries on the page were searched with, not what is being typed.
  const [search, setSearch] = useState(NO_SEARCH);
  const [hasOlder, setHasOlder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    if (!may) return;
    // Answers can arrive in another order than the questions.
    let current = true;
    setBusy(true);
    setMessage(undefined);
    auditEvents(id, search)
      .then(
        (page) => {
          if (!current) return;
          setEvents(page.events);
          setHasOlder(page.has_older);
        },
        (reason) => current && setMessage(fail(reason).message),
      )
      .finally(() => current && setBusy(false));
    return () => {
      current = false;
    };
  }, [id, may, fail, search]);

  async function older() {
    setBusy(true);
    setMessage(undefined);
    try {
      const page = await auditEvents(id, search, events?.at(-1)?.id);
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
          <SearchForm busy={busy} onSearch={setSearch} />
          <p role="status" className="mt-8 text-stone not-empty:mb-[-1rem]">
            {search !== NO_SEARCH && !busy && found(events.length, hasOlder)}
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

const found = (shown: number, more: boolean) => {
  if (shown === 0) return "No entry matches. Try fewer words or a longer period.";
  if (more) return `The newest ${shown} entries that match`;
  return shown === 1 ? "1 entry matches" : `${shown} entries match`;
};

/** It asks the API, so it finds entries that aren't on the page yet. */
function SearchForm({ busy, onSearch }: { busy: boolean; onSearch: (search: Search) => void }) {
  const [words, setWords] = useState(NO_SEARCH);
  const set = (part: keyof Search) => (event: { target: { value: string } }) =>
    setWords({ ...words, [part]: event.target.value });
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch({ ...words });
  }
  return (
    <search aria-label="Audit log">
      <form onSubmit={submit} className="mt-8 grid gap-5 bg-night p-5 sm:grid-cols-3 sm:p-7">
        <div className="sm:col-span-3">
          <Field
            label="Search"
            type="search"
            maxLength={100}
            hint="A person, a system or what happened. For example: approved chat"
            value={words.q}
            onChange={set("q")}
          />
        </div>
        <Select
          label="About"
          value={words.kind}
          onChange={(event) => setWords({ ...words, kind: event.target.value as Kind | "" })}
        >
          <option value="">Everything</option>
          {Object.entries(KINDS).map(([kind, name]) => (
            <option key={kind} value={kind}>
              {name}
            </option>
          ))}
        </Select>
        <Field label="From" type="date" max={words.to} value={words.from} onChange={set("from")} />
        <Field label="To" type="date" min={words.from} value={words.to} onChange={set("to")} />
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 sm:col-span-3">
          <button type="submit" className={primaryButton} disabled={busy}>
            Search
          </button>
          <button
            type="button"
            className={linkButton}
            onClick={() => {
              setWords(NO_SEARCH);
              onSearch(NO_SEARCH);
            }}
          >
            Clear
          </button>
        </div>
      </form>
    </search>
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
