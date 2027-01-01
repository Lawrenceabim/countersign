import { useEffect, useState } from "react";
import { type Member, members } from "../api/organisations";
import { isGap, type NewCondition, type Review } from "../api/reviews";
import { isoDay } from "./days";
import { EditForm } from "./editing";
import { Field, FormMessage, linkButton, Select, TextArea } from "./form";
import { useOrganisation, useSignedIn } from "./signedIn";

type Row = NewCondition & { row: number; gap?: string };

/**
 * An approval always ends. One year is only the suggestion. Each gap in the safeguards needs a
 * condition, so the form starts with one for each.
 */
export function ApproveForm({
  review,
  send,
  onSaved,
  onCancel,
}: {
  review: Review;
  send: (body: {
    reason: string;
    valid_until: string;
    conditions: NewCondition[];
  }) => Promise<Review>;
  onSaved: (review: Review) => void;
  onCancel: () => void;
}) {
  const { fail } = useSignedIn();
  const { id } = useOrganisation();
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(() => isoDay(1));
  const [people, setPeople] = useState<Member[]>([]);
  const [message, setMessage] = useState<string>();
  const empty = { text: "", person_id: review.owner?.id ?? "", due: isoDay(0, 30) };
  const [rows, setRows] = useState<Row[]>(() =>
    review.safeguards.filter(isGap).map((one, row) => ({
      ...empty,
      control: one.id,
      gap: one.name,
      text: one.note.slice(0, 500),
      row,
    })),
  );
  useEffect(() => {
    members(id).then(setPeople, (problem) => setMessage(fail(problem).message));
  }, [id, fail]);

  const untreated = review.risks.filter((one) => !one.treatment).length;
  const unproven = review.safeguards.filter(
    (one) => one.status === "in_place" && one.evidence.length === 0,
  ).length;
  const change = (row: number, part: Partial<NewCondition>) =>
    setRows(rows.map((one) => (one.row === row ? { ...one, ...part } : one)));
  return (
    <EditForm
      title={`Approve ${review.system_name}`}
      button="Approve"
      save={() =>
        send({
          reason,
          valid_until: until,
          conditions: rows.map(({ control, text, person_id, due }) => ({
            control,
            text,
            person_id,
            due,
          })),
        })
      }
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(error) => (
        <>
          {untreated > 0 && (
            <p className="border-copper border-l-2 pl-4">
              Nothing is done yet about {untreated} of {review.risks.length}{" "}
              {review.risks.length === 1 ? "risk" : "risks"}. By approving, you accept that.
            </p>
          )}
          {unproven > 0 && (
            <p className="border-copper border-l-2 pl-4">
              {unproven === 1
                ? "1 safeguard is in place without evidence."
                : `${unproven} safeguards are in place without evidence.`}{" "}
              You rely on the owner’s word there.
            </p>
          )}
          <TextArea
            label="Why it may be used"
            hint="Say what convinced you. This stays in the decision record."
            required
            maxLength={2000}
            rows={5}
            value={reason}
            error={error?.fields.reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Field
            label="Approved until"
            type="date"
            hint="Two years at most. After that day, somebody has to look again."
            required
            min={isoDay(0, 1)}
            max={isoDay(2)}
            value={until}
            error={error?.fields.valid_until}
            onChange={(event) => setUntil(event.target.value)}
          />
          <div className="grid gap-6">
            <h3 className="text-2xl">Conditions</h3>
            <FormMessage>{message ?? error?.fields.conditions}</FormMessage>
            {rows.length === 0 && (
              <p className="text-stone">None yet. Add one if something still has to happen.</p>
            )}
            {rows.map(({ row, gap, text, person_id, due }, i) => (
              <fieldset key={row} className="grid gap-4 border-copper border-l-2 pl-4">
                <legend className="float-left mb-1 font-semibold">
                  {gap ? `Gap: ${gap}` : `Condition ${i + 1}`}
                </legend>
                <Field
                  label="What has to happen"
                  required
                  maxLength={500}
                  value={text}
                  onChange={(event) => change(row, { text: event.target.value })}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select
                    label="Who does it"
                    required
                    value={person_id}
                    onChange={(event) => change(row, { person_id: event.target.value })}
                  >
                    {people.map((one) => (
                      <option key={one.id} value={one.id}>
                        {one.name}
                      </option>
                    ))}
                  </Select>
                  <Field
                    label="Until"
                    type="date"
                    required
                    min={isoDay(0)}
                    max={until}
                    value={due}
                    onChange={(event) => change(row, { due: event.target.value })}
                  />
                </div>
                {!gap && (
                  <div>
                    <button
                      type="button"
                      className={linkButton}
                      aria-label={`Remove condition ${i + 1}`}
                      onClick={() => setRows(rows.filter((one) => one.row !== row))}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </fieldset>
            ))}
            {rows.length < 30 && (
              <div>
                <button
                  type="button"
                  className={linkButton}
                  onClick={() =>
                    setRows([...rows, { ...empty, control: "", row: (rows.at(-1)?.row ?? -1) + 1 }])
                  }
                >
                  Add a condition
                </button>
              </div>
            )}
          </div>
          <p className="text-stone">
            This is final. A mistake can only be corrected with a new review.
          </p>
        </>
      )}
    </EditForm>
  );
}
