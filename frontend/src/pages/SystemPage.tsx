import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import type { ApiError } from "../api/client";
import {
  ALL_PARTS,
  assignOwner,
  changedParts,
  changeFacts,
  type Description,
  describeAgain,
  system as load,
  missingParts,
  PARTS,
  STAGES,
  type System,
  type Version,
} from "../api/systems";
import { Field, FormMessage, linkButton, primaryButton } from "../components/form";
import { Notice } from "../components/Layout";
import { PageHeading } from "../components/PageHeading";
import { useOrganisation, useSignedIn } from "../components/signedIn";
import { DescriptionFields, FactsFields, OwnerField } from "../components/systemFields";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });
const moment = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

type Editing = "facts" | "owner" | "description";

export function SystemPage() {
  const { fail } = useSignedIn();
  const { id, name } = useOrganisation();
  const { systemId = "" } = useParams();
  const [system, setSystem] = useState<System>();
  const [error, setError] = useState<ApiError>();
  const [editing, setEditing] = useState<Editing>();
  const [done, setDone] = useState<string>();
  const status = useRef<HTMLDivElement>(null);

  useEffect(() => {
    load(id, systemId).then(setSystem, (reason) => setError(fail(reason)));
  }, [id, systemId, fail]);

  if (error)
    return error.status === 404 ? (
      <Notice title="Not found">There is no such AI system in {name}.</Notice>
    ) : (
      <FormMessage>{error.message}</FormMessage>
    );
  const current = system?.versions[0];
  if (!system || !current) return null;

  // One form at a time, so that opening another can't throw away what somebody typed.
  const offers = (action: System["allowed_actions"][number]) =>
    !editing && system.allowed_actions.includes(action);
  const close = () => {
    setEditing(undefined);
    // The button that had the focus is gone.
    status.current?.focus();
  };
  const edit = (what: Editing) => {
    setDone(undefined);
    setEditing(what);
  };
  const saved = (words: string) => (now: System) => {
    setSystem(now);
    setDone(words);
    close();
  };
  const ids = [id, system.id] as const;
  const missing = missingParts(current);

  return (
    <>
      <Link to=".." relative="path" className={`${linkButton} mb-3 text-stone`}>
        All AI systems
      </Link>
      <PageHeading above={name}>{system.name}</PageHeading>
      <div
        ref={status}
        tabIndex={-1}
        role="status"
        className="mt-5 outline-none not-empty:border-bone not-empty:border-l-2 not-empty:pl-4"
      >
        {done}
      </div>
      <div className="mt-8 grid gap-14 lg:grid-cols-[1fr_1.7fr] lg:gap-20">
        <div className="grid content-start gap-10">
          {editing === "facts" ? (
            <FactsForm
              system={system}
              save={(facts) => changeFacts(...ids, facts)}
              onSaved={saved("Saved.")}
              onCancel={close}
            />
          ) : (
            <section>
              <h2 className="text-3xl">Today</h2>
              <dl className="mt-5 border-walnut border-t">
                <Fact name="Stage">{STAGES[system.stage]}</Fact>
                {(system.stage === "in_use" || system.stage === "retired") && (
                  <Fact name="In use since">
                    {system.in_use_since && day.format(new Date(`${system.in_use_since}T00:00`))}
                  </Fact>
                )}
              </dl>
              {offers("edit_system") && (
                <button type="button" className={linkButton} onClick={() => edit("facts")}>
                  Change name or stage
                </button>
              )}
            </section>
          )}
          {editing === "owner" ? (
            <OwnerForm
              system={system}
              save={(owner) => assignOwner(...ids, owner)}
              onSaved={saved("Changed the owner.")}
              onCancel={close}
            />
          ) : (
            <section>
              <h2 className="text-3xl">Owner</h2>
              <p className={`mt-4 text-lg ${system.owner ? "" : "text-copper"}`}>
                {system.owner?.name ?? "No owner"}
              </p>
              {offers("assign_owner") && (
                <button type="button" className={linkButton} onClick={() => edit("owner")}>
                  {system.owner ? "Change owner" : "Name an owner"}
                </button>
              )}
            </section>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-14">
          {editing === "description" ? (
            <DescriptionForm
              current={current}
              save={(body) => describeAgain(...ids, body)}
              reload={async () => {
                const now = await load(...ids);
                setSystem(now);
                return now.versions[0];
              }}
              onSaved={saved("Saved as a new version. The one before stays in the history.")}
              onCancel={close}
            />
          ) : (
            <section>
              <h2 className="text-3xl">Description</h2>
              <p className="mt-2 text-stone">
                Version {current.number}, saved by {current.created_by} on{" "}
                {day.format(new Date(current.created_at))}.
                {missing.length > 0 &&
                  ` ${missing.length} of ${ALL_PARTS.length} parts are not recorded.`}
              </p>
              <dl className="mt-5 border-walnut border-t">
                {ALL_PARTS.map((part) => (
                  <Fact key={part} name={PARTS[part][0]}>
                    {current[part]}
                  </Fact>
                ))}
              </dl>
              {offers("edit_system") && (
                <button
                  type="button"
                  className={`mt-8 ${primaryButton}`}
                  onClick={() => edit("description")}
                >
                  Update the description
                </button>
              )}
              {!system.allowed_actions.includes("edit_system") && (
                <p className="mt-5 max-w-[52ch] text-stone">
                  Only the owner or a reviewer can change this system.
                </p>
              )}
            </section>
          )}
          <History versions={system.versions} />
        </div>
      </div>
    </>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-1 border-walnut border-b py-4 sm:grid-cols-[10rem_1fr]">
      <dt className="text-stone">{name}</dt>
      <dd className="whitespace-pre-line break-words">
        {children || <span className="text-copper">Not recorded</span>}
      </dd>
    </div>
  );
}

function History({ versions }: { versions: Version[] }) {
  return (
    <section>
      <h2 className="text-3xl">History</h2>
      <ol className="mt-5 border-walnut border-t">
        {versions.map((version, i) => {
          const before = versions[i + 1];
          return (
            <li key={version.number} className="border-walnut border-b py-4">
              <p className="font-semibold">Version {version.number}</p>
              <p className="text-stone">
                {version.created_by}, {moment.format(new Date(version.created_at))}
              </p>
              {version.reason && <p className="mt-1 break-words">{version.reason}</p>}
              {before ? (
                <details className="mt-1">
                  <summary className="inline-flex min-h-8 cursor-pointer items-center underline underline-offset-4">
                    Changed:{" "}
                    {changedParts(version, before)
                      .map((part) => PARTS[part][0].toLowerCase())
                      .join(", ")}
                  </summary>
                  <div className="mt-3 bg-night p-5">
                    <Changes from={before} to={version} />
                  </div>
                </details>
              ) : (
                <p className="mt-1">Registered</p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Changes({ from, to }: { from: Version; to: Version }) {
  return (
    <dl className="grid gap-4">
      {changedParts(to, from).map((part) => (
        <div key={part}>
          <dt className="font-semibold">{PARTS[part][0]}</dt>
          <dd className="mt-1 whitespace-pre-line break-words text-stone">
            Before: {from[part] || "not recorded"}
          </dd>
          <dd className="mt-1 whitespace-pre-line break-words">
            After: {to[part] || "not recorded"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A form in place of what it changes. It stays open, with everything typed, if saving fails. */
function EditForm({
  title,
  save,
  onSaved,
  onCancel,
  children,
}: {
  title: string;
  save: () => Promise<System>;
  onSaved: (system: System) => void;
  onCancel: () => void;
  children: (error?: ApiError) => ReactNode;
}) {
  const { fail } = useSignedIn();
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [error, setError] = useState<ApiError>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await save());
    } catch (reason) {
      setError(fail(reason));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label={title} className="grid gap-6 bg-night p-5 sm:p-7">
      <div>
        <h2 ref={heading} tabIndex={-1} className="mb-2 text-3xl outline-none">
          {title}
        </h2>
        <FormMessage>{error?.message}</FormMessage>
      </div>
      {children(error)}
      <div className="flex flex-wrap items-center gap-8">
        <button type="submit" className={primaryButton} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className={linkButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type FormProps<T> = {
  save: (value: T) => Promise<System>;
  onSaved: (system: System) => void;
  onCancel: () => void;
};

function FactsForm({
  system: { name, stage, in_use_since },
  save,
  ...rest
}: FormProps<Parameters<typeof changeFacts>[2]> & { system: System }) {
  const [facts, setFacts] = useState({ name, stage, in_use_since });
  return (
    <EditForm title="Name and stage" save={() => save(facts)} {...rest}>
      {(error) => <FactsFields value={facts} error={error} onChange={setFacts} />}
    </EditForm>
  );
}

function OwnerForm({ system, save, ...rest }: FormProps<string | null> & { system: System }) {
  const [owner, setOwner] = useState(system.owner?.id ?? "");
  return (
    <EditForm title="Who looks after it" save={() => save(owner || null)} {...rest}>
      {() => <OwnerField value={owner} onChange={setOwner} />}
    </EditForm>
  );
}

/**
 * If somebody saved a newer version meanwhile, the person sees what that one changed and decides
 * what to take over. Only then does their text count as based on it.
 */
function DescriptionForm({
  current,
  save,
  reload,
  ...rest
}: FormProps<Parameters<typeof describeAgain>[2]> & {
  current: Version;
  reload: () => Promise<Version | undefined>;
}) {
  const { fail } = useSignedIn();
  const [base, setBase] = useState(current);
  const [newer, setNewer] = useState<{ from: Version; to: Version }>();
  const [problem, setProblem] = useState<string>();
  const [texts, setTexts] = useState<Description>(() => {
    const { purpose, vendor, model, data_used, people, regions } = current;
    return { purpose, vendor, model, data_used, people, regions };
  });
  const [reason, setReason] = useState("");

  async function compare() {
    setProblem(undefined);
    try {
      const to = await reload();
      if (!to) return;
      setNewer({ from: base, to });
      setBase(to);
    } catch (reason) {
      setProblem(fail(reason).message);
    }
  }

  return (
    <EditForm
      title="Update the description"
      save={() => save({ ...texts, reason, based_on: base.number })}
      {...rest}
    >
      {(error) => (
        <>
          {error?.code === "outdated" && newer?.to !== base && (
            <button type="button" className={`${linkButton} justify-self-start`} onClick={compare}>
              Show what they changed
            </button>
          )}
          <FormMessage>{problem}</FormMessage>
          {newer && (
            <section aria-label="Newer version" className="border border-stone/60 p-5">
              <p className="mb-4">
                {newer.to.created_by} saved version {newer.to.number}. Your text below is unchanged.
                Copy over what you want to keep, then save.
              </p>
              <Changes from={newer.from} to={newer.to} />
            </section>
          )}
          <DescriptionFields value={texts} error={error} onChange={setTexts} />
          <Field
            label="Why it changed"
            hint="Optional. For example, “The vendor replaced the model.”"
            maxLength={300}
            value={reason}
            error={error?.fields.reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </>
      )}
    </EditForm>
  );
}
