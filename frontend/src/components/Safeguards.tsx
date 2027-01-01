import { useState } from "react";
import {
  SAFEGUARD,
  type Safeguard,
  type SafeguardStatus,
  type SafeguardWords as Words,
} from "../api/reviews";
import { EditForm } from "./editing";
import { Field, linkButton, Select, TextArea } from "./form";
import { type Props, Theirs, useMerge } from "./reviewForms";

/** What is known about one safeguard. Without a document, "in place" is only somebody's word. */
export function SafeguardWords({ safeguard: one }: { safeguard: Safeguard }) {
  const done = one.status === "in_place" || one.status === "not_needed";
  return (
    <>
      <div className="flex flex-wrap justify-between gap-x-6">
        <h3 className="font-semibold text-lg">{one.name}</h3>
        <p className={done ? "text-stone" : "text-copper"}>
          {one.status ? SAFEGUARD[one.status] : "Not filled in"}
        </p>
      </div>
      <p className="text-stone">{one.help}</p>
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
      <p className="mt-2 text-[15px] text-stone">Helps address: {one.helps.join("; ")}</p>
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
          <p className="text-stone">{saved.help}</p>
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
