import { useState } from "react";
import { type Condition, plainDay, type Review } from "../api/reviews";
import { isoDay } from "./days";
import { EditForm } from "./editing";
import { Field, linkButton, TextArea } from "./form";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });
type Done = { note: string; url: string };

/** What the approval depends on, and what somebody recorded about it. */
export function Conditions({
  conditions,
  editing,
  onEdit,
  send,
  onSaved,
  onCancel,
}: {
  conditions: Condition[];
  /** The condition whose form is open. */
  editing?: string;
  /** Missing while another form is open. */
  onEdit?: (id: string) => void;
  send: (id: string, body: Done) => Promise<Review>;
  onSaved: (review: Review) => void;
  onCancel: () => void;
}) {
  return (
    <section>
      <h2 className="text-3xl">Conditions</h2>
      <ul className="mt-5 border-walnut border-t">
        {conditions.map((one) => (
          <li key={one.id} className="border-walnut border-b py-5">
            <p className="break-words font-semibold text-lg">{one.text}</p>
            {one.done_at ? (
              <>
                <p className="text-stone">
                  Recorded as done by {one.done_by}, {day.format(new Date(one.done_at))}
                </p>
                <p className="mt-2 whitespace-pre-line break-words">{one.done_note}</p>
                {one.done_url && (
                  <a href={one.done_url} target="_blank" rel="noreferrer" className={linkButton}>
                    Open the evidence
                  </a>
                )}
              </>
            ) : (
              <p className="text-copper">
                {one.person}, {one.due < isoDay(0) ? "overdue since" : "due"} {plainDay(one.due)}
              </p>
            )}
            {editing === one.id && (
              <div className="mt-4">
                <DoneForm send={(body) => send(one.id, body)} {...{ onSaved, onCancel }} />
              </div>
            )}
            {one.may_complete && onEdit && (
              <button
                type="button"
                className={linkButton}
                aria-label={`Record as done: ${one.text}`}
                onClick={() => onEdit(one.id)}
              >
                Record as done
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function DoneForm({
  send,
  onSaved,
  onCancel,
}: {
  send: (body: Done) => Promise<Review>;
  onSaved: (review: Review) => void;
  onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  return (
    <EditForm
      title="Record as done"
      save={() => send({ note, url })}
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(error) => (
        <>
          <TextArea
            label="What was done"
            hint="This is final."
            required
            maxLength={2000}
            value={note}
            error={error?.fields.note}
            onChange={(event) => setNote(event.target.value)}
          />
          <Field
            label="Link to the evidence"
            hint="Optional. For example, the minutes or the new test report."
            type="url"
            pattern="https?://.*"
            maxLength={1000}
            value={url}
            error={error?.fields.url}
            onChange={(event) => setUrl(event.target.value)}
          />
        </>
      )}
    </EditForm>
  );
}
