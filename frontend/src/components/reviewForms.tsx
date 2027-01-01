import { useState } from "react";
import { ApiError } from "../api/client";
import {
  ALL_QUESTIONS,
  type Answers,
  QUESTIONS,
  type Review,
  RISK_PARTS,
  type Risk,
  type RiskPart,
  type SavedRisk,
  SEVERITY,
  type Severity,
} from "../api/reviews";
import { EditForm } from "./editing";
import { Field, Select, TextArea } from "./form";

export type Props<T> = {
  review: Review;
  /** Sends it, based on a revision. */
  send: (value: T, based_on: number) => Promise<Review>;
  reload: () => Promise<Review>;
  onSaved: (review: Review) => void;
  onCancel: () => void;
};
type Words = Record<string, string>;
type Labels = Record<string, readonly [string, string]>;

/**
 * Every change of a review gives it a new revision, so the API often refuses for a reason that has
 * nothing to do with this form: somebody added a risk while this person wrote an answer. Then it is
 * sent again. Only if the same words changed does the person see them and decide.
 */
export function useMerge<T extends Words>(
  { review, send, reload }: Pick<Props<T>, "review" | "send" | "reload">,
  pick: (review: Review) => T | undefined,
) {
  const [base, setBase] = useState(review);
  const [theirs, setTheirs] = useState<Words>();

  async function save(value: T): Promise<Review> {
    try {
      return await send(value, base.revision);
    } catch (reason) {
      if (!(reason instanceof ApiError) || reason.code !== "outdated") throw reason;
    }
    const now = await reload();
    const [before, after] = [pick(base), pick(now)];
    if (!before || !after)
      throw new ApiError(409, "Somebody removed this while you were writing. Cancel, or copy it.");
    setBase(now);
    const changed = Object.entries(after).filter(([name, text]) => before[name] !== text);
    if (changed.length === 0) return send(value, now.revision);
    setTheirs(Object.fromEntries(changed));
    throw new ApiError(409, "Somebody changed this while you were writing. Yours isn’t saved yet.");
  }
  return { save, theirs };
}

export function Theirs({
  words,
  labels,
  say = (_, text) => text,
}: {
  words?: Words;
  labels: Labels;
  /** Turns a saved value into words. */
  say?: (name: string, value: string) => string;
}) {
  if (!words) return null;
  return (
    <section aria-label="Saved by somebody else" className="border border-stone/60 p-5">
      <p className="mb-4">
        Your text below is unchanged. Copy over what you want to keep, then save.
      </p>
      <dl className="grid gap-4">
        {Object.entries(words).map(([name, text]) => (
          <div key={name}>
            <dt className="font-semibold">{labels[name]?.[0]}</dt>
            <dd className="mt-1 whitespace-pre-line break-words text-stone">
              {say(name, text) || "Nothing"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const answersOf = ({ need, oversight, limits, informed }: Review): Answers => ({
  need,
  oversight,
  limits,
  informed,
});

export function AnswersForm(props: Props<Answers>) {
  const [answers, setAnswers] = useState(() => answersOf(props.review));
  const { save, theirs } = useMerge(props, answersOf);
  return (
    <EditForm
      title="Assessment"
      save={() => save(answers)}
      onSaved={props.onSaved}
      onCancel={props.onCancel}
    >
      {(error) => (
        <>
          <p className="text-stone">You can save with gaps and finish later.</p>
          <Theirs words={theirs} labels={QUESTIONS} />
          {ALL_QUESTIONS.map((one) => (
            <TextArea
              key={one}
              label={QUESTIONS[one][0]}
              hint={QUESTIONS[one][1]}
              maxLength={2000}
              rows={4}
              value={answers[one]}
              error={error?.fields[one]}
              onChange={(event) => setAnswers({ ...answers, [one]: event.target.value })}
            />
          ))}
        </>
      )}
    </EditForm>
  );
}

const EMPTY: Risk = { harm: "", who: "", severity: "serious", treatment: "" };
const risk = ({ harm, who, severity, treatment }: SavedRisk): Risk => ({
  harm,
  who,
  severity,
  treatment,
});

/** Without `saved`, it adds a new risk. */
export function RiskForm({ saved, ...props }: Props<Risk> & { saved?: SavedRisk }) {
  const [value, setValue] = useState(saved ? risk(saved) : EMPTY);
  const { save, theirs } = useMerge<Risk>(props, (review) => {
    if (!saved) return EMPTY;
    const now = review.risks.find((one) => one.id === saved.id);
    return now && risk(now);
  });
  const set = (part: RiskPart) => (event: { target: { value: string } }) =>
    setValue({ ...value, [part]: event.target.value });
  const words = (part: RiskPart) => ({ label: RISK_PARTS[part][0], hint: RISK_PARTS[part][1] });
  return (
    <EditForm
      title={saved ? "Change the risk" : "Add a risk"}
      save={() => save(value)}
      onSaved={props.onSaved}
      onCancel={props.onCancel}
    >
      {(error) => (
        <>
          <Theirs
            words={theirs}
            labels={RISK_PARTS}
            say={(name, text) => (name === "severity" ? SEVERITY[text as Severity][0] : text)}
          />
          <TextArea
            {...words("harm")}
            required
            maxLength={1000}
            value={value.harm}
            error={error?.fields.harm}
            onChange={set("harm")}
          />
          <Field
            {...words("who")}
            required
            maxLength={300}
            value={value.who}
            error={error?.fields.who}
            onChange={set("who")}
          />
          <Select
            label={RISK_PARTS.severity[0]}
            hint={`${SEVERITY[value.severity][0]} means ${SEVERITY[value.severity][1]}.`}
            value={value.severity}
            error={error?.fields.severity}
            onChange={set("severity")}
          >
            {Object.entries(SEVERITY).map(([name, [label]]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </Select>
          <TextArea
            {...words("treatment")}
            maxLength={1000}
            value={value.treatment}
            error={error?.fields.treatment}
            onChange={set("treatment")}
          />
        </>
      )}
    </EditForm>
  );
}

/** For sending back and for withdrawing. What the person typed stays if it can't be saved. */
export function NoteForm({
  title,
  button,
  label,
  hint,
  required,
  send,
  onSaved,
  onCancel,
}: {
  title: string;
  button: string;
  label: string;
  hint: string;
  required?: boolean;
  send: (note: string) => Promise<Review>;
  onSaved: (review: Review) => void;
  onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  return (
    <EditForm
      title={title}
      button={button}
      save={() => send(note)}
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(error) => (
        <TextArea
          label={label}
          hint={hint}
          required={required}
          maxLength={2000}
          rows={5}
          value={note}
          error={error?.fields.note}
          onChange={(event) => setNote(event.target.value)}
        />
      )}
    </EditForm>
  );
}

const isoDay = (years: number, days = 0) => {
  const date = new Date();
  date.setFullYear(date.getFullYear() + years);
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

/** An approval always ends. One year is only the suggestion. */
export function ApproveForm({
  review,
  send,
  onSaved,
  onCancel,
}: {
  review: Review;
  send: (body: { reason: string; valid_until: string }) => Promise<Review>;
  onSaved: (review: Review) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(() => isoDay(1));
  const untreated = review.risks.filter((one) => !one.treatment).length;
  return (
    <EditForm
      title={`Approve ${review.system_name}`}
      button="Approve"
      save={() => send({ reason, valid_until: until })}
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
          <p className="text-stone">
            This is final. A mistake can only be corrected with a new review.
          </p>
        </>
      )}
    </EditForm>
  );
}
