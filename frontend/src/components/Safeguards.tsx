import { useState } from "react";
import { ApiError } from "../api/client";
import {
  SAFEGUARD,
  type Safeguard,
  type SafeguardStatus,
  type SafeguardWords as Words,
} from "../api/reviews";
import { EditForm } from "./editing";
import { Field, linkButton, Select, TextArea } from "./form";
import { type Props, Theirs, useMerge } from "./reviewForms";

/** What is known about one safeguard. An empty one is short, as the form explains it. Without a document, "in place" is only somebody's word. */
export function SafeguardWords({ safeguard: one }: { safeguard: Safeguard }) {
  const done = one.status === "in_place" || one.status === "not_needed";
  return (
    <>
      <div className="flex flex-1 flex-wrap justify-between gap-x-6">
        <h3 className="font-semibold text-lg">{one.name}</h3>
        <p className={done ? "text-stone" : "text-copper"}>
          {one.status ? SAFEGUARD[one.status] : "Not filled in"}
        </p>
      </div>
      {one.status && <p className="text-stone">{one.help}</p>}
      {one.note && <p className="mt-2 whitespace-pre-line break-words">{one.note}</p>}
      {one.evidence.length > 0 && (
        <ul aria-label="Evidence" className="mt-1">
          {one.evidence.map(({ title, url }) => (
            <li key={title + url}>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className={`${linkButton} break-words`}
              >
                {title}
              </a>
            </li>
          ))}
        </ul>
      )}
      {one.status === "in_place" && one.evidence.length === 0 && (
        <p className="mt-2 text-copper">No evidence provided</p>
      )}
      {one.status && (
        <p className="mt-2 text-[15px] text-stone">Helps address: {one.helps.join("; ")}</p>
      )}
    </>
  );
}

const NOTE: Record<SafeguardStatus, [label: string, hint: string]> = {
  in_place: ["How it works", "Optional. Say who does what."],
  planned: ["What is planned", "Optional. An approval will need a condition for it."],
  missing: ["What is missing", "Optional. An approval will need a condition for it."],
  not_needed: ["Why it isn’t needed", "A reviewer reads this."],
};
const LABELS = { status: ["Status", ""], note: ["Note", ""], evidence: ["Evidence", ""] } as const;

type Link = Safeguard["evidence"][number];
/** With a number, so that a field keeps its text when a link above it is removed. */
type Row = Link & { row: number };

// The form for two people at once compares words, so the links become one.
const flat = (one?: Pick<Safeguard, "status" | "note" | "evidence">) => ({
  status: one?.status ?? "",
  note: one?.note ?? "",
  evidence: JSON.stringify((one?.evidence ?? []).map(({ title, url }) => ({ title, url }))),
});
const say = (name: string, value: string) => {
  if (name === "status") return value && SAFEGUARD[value as SafeguardStatus];
  if (name === "note") return value;
  return (JSON.parse(value) as Link[]).map(({ title, url }) => `${title}: ${url}`).join("\n");
};

export function SafeguardForm({ saved, ...props }: Props<Words> & { saved: Safeguard }) {
  const [status, setStatus] = useState(saved.status);
  const [note, setNote] = useState(saved.note);
  const [links, setLinks] = useState<Row[]>(saved.evidence.map((one, row) => ({ ...one, row })));
  const { save, theirs } = useMerge(
    {
      ...props,
      send: (words: ReturnType<typeof flat>, based_on) =>
        props.send(
          {
            status: words.status as SafeguardStatus,
            note: words.note,
            evidence: JSON.parse(words.evidence),
          },
          based_on,
        ),
    },
    (review) => flat(review.safeguards.find((one) => one.id === saved.id)),
  );
  const change = (row: number, part: Partial<Link>) =>
    setLinks(links.map((one) => (one.row === row ? { ...one, ...part } : one)));
  const [label, hint] = NOTE[status ?? "in_place"];
  return (
    <EditForm
      title={saved.name}
      save={() => save(flat({ status, note, evidence: links }))}
      onSaved={props.onSaved}
      onCancel={props.onCancel}
    >
      {(error) => (
        <>
          <div className="text-stone">
            <p>{saved.help}</p>
            <p className="mt-2 text-[15px]">Helps address: {saved.helps.join("; ")}</p>
          </div>
          <Theirs words={theirs} labels={LABELS} say={say} />
          <Select
            label="Status"
            required
            value={status ?? ""}
            error={error?.fields.status}
            onChange={(event) => setStatus(event.target.value as SafeguardStatus)}
          >
            {!status && <option value="">Choose one</option>}
            {Object.entries(SAFEGUARD).map(([name, text]) => (
              <option key={name} value={name}>
                {text}
              </option>
            ))}
          </Select>
          <TextArea
            label={label}
            hint={hint}
            required={status === "not_needed"}
            maxLength={2000}
            value={note}
            error={error?.fields.note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="grid gap-5">
            <p>
              <span className="font-semibold">Evidence</span>
              <span className="mt-1 block text-[15px] text-stone">
                Link to the document that shows it, best to one fixed version. Countersign stores
                the link and not the document.
              </span>
            </p>
            {links.map(({ row, title, url }, i) => (
              <fieldset key={row} className="grid gap-4 border-walnut border-l-2 pl-4">
                <legend className="sr-only">Link {i + 1}</legend>
                <Field
                  label="Name of the document"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(event) => change(row, { title: event.target.value })}
                />
                <Field
                  label="Address"
                  type="url"
                  pattern="https?://.*"
                  placeholder="https://"
                  required
                  maxLength={1000}
                  value={url}
                  error={error?.fields.evidence}
                  onChange={(event) => change(row, { url: event.target.value })}
                />
                <div>
                  <button
                    type="button"
                    className={linkButton}
                    aria-label={`Remove link ${i + 1}`}
                    onClick={() => setLinks(links.filter((one) => one.row !== row))}
                  >
                    Remove
                  </button>
                </div>
              </fieldset>
            ))}
            {links.length < 10 && (
              <div>
                <button
                  type="button"
                  className={linkButton}
                  onClick={() =>
                    setLinks([...links, { title: "", url: "", row: (links.at(-1)?.row ?? -1) + 1 }])
                  }
                >
                  Add a link
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </EditForm>
  );
}

/** One step for each safeguard, so that the end is in sight. */
export function Filled({ count, of, words }: { count: number; of: number; words: string }) {
  return (
    <div>
      <p>
        {count} of {of} {words}
      </p>
      <div aria-hidden="true" className="mt-2 flex gap-1">
        {Array.from({ length: of }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the steps are all the same
            key={i}
            className={`h-1.5 flex-1 ${i < count ? "bg-bone" : "bg-walnut"}`}
          />
        ))}
      </div>
    </div>
  );
}

type Choice = { status: SafeguardStatus; note: string };

/**
 * All empty safeguards on one page, with one save. Each one still needs its own answer: nothing is
 * chosen beforehand, and there is no button for all of them.
 */
export function SafeguardsForm(
  props: Props<{ control: string; status: SafeguardStatus; note: string }[]>,
) {
  // The list stays as it was at the start, also if somebody else fills in one of them.
  const [asked] = useState(() => props.review.safeguards.filter((one) => !one.status));
  const [chosen, setChosen] = useState<Record<string, Choice>>({});
  const count = Object.keys(chosen).length;
  const { save, theirs } = useMerge(
    {
      ...props,
      send: (_: Record<string, string>, based_on) =>
        props.send(
          Object.entries(chosen).map(([control, one]) => ({ control, ...one })),
          based_on,
        ),
    },
    ({ safeguards }) =>
      Object.fromEntries(
        safeguards
          .filter((one) => asked.some(({ id }) => id === one.id))
          .map(({ id, status, note }) => [
            id,
            status ? [SAFEGUARD[status], note].filter(Boolean).join("\n") : "",
          ]),
      ),
  );
  return (
    <EditForm
      title="Fill in the safeguards"
      save={async () => {
        if (!count) throw new ApiError(400, "Choose a status for at least one safeguard.");
        return save({});
      }}
      onSaved={props.onSaved}
      onCancel={props.onCancel}
    >
      {() => (
        <>
          <p className="text-stone">
            Planned and missing are valid answers: an approval then needs a condition for each. You
            can save with gaps and finish later. Links to evidence come afterwards, with “Change”.
          </p>
          <Theirs
            words={theirs}
            labels={Object.fromEntries(asked.map(({ id, name }) => [id, [name, ""]]))}
          />
          {asked.map((one) => {
            const mine = chosen[one.id];
            const set = (part: Partial<Choice>) =>
              setChosen((all) => ({
                ...all,
                [one.id]: { status: "missing", note: "", ...all[one.id], ...part },
              }));
            return (
              <fieldset
                key={one.id}
                aria-describedby={`${one.id}-help`}
                className="border-walnut border-t pt-5"
              >
                <legend className="float-left mb-1 w-full font-semibold">{one.name}</legend>
                <p id={`${one.id}-help`} className="clear-both text-[15px] text-stone">
                  {one.help} {one.helps.join("; ")}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-8">
                  {Object.entries(SAFEGUARD).map(([status, text]) => (
                    <label
                      key={status}
                      className="flex min-h-11 cursor-pointer items-start gap-3 py-2"
                    >
                      <input
                        type="radio"
                        name={one.id}
                        className="choice"
                        checked={mine?.status === status}
                        onChange={() => set({ status: status as SafeguardStatus })}
                      />
                      {text}
                    </label>
                  ))}
                </div>
                {mine && mine.status !== "in_place" && (
                  <div className="mt-3">
                    <TextArea
                      label={NOTE[mine.status][0]}
                      hint={mine.status === "not_needed" ? NOTE.not_needed[1] : "Optional."}
                      required={mine.status === "not_needed"}
                      maxLength={2000}
                      rows={2}
                      value={mine.note}
                      onChange={(event) => set({ note: event.target.value })}
                    />
                  </div>
                )}
              </fieldset>
            );
          })}
          <div className="sticky bottom-0 border-walnut border-t bg-night py-3">
            <Filled count={count} of={asked.length} words="chosen" />
          </div>
        </>
      )}
    </EditForm>
  );
}
