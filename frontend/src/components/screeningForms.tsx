import { useEffect, useState } from "react";
import {
  LEVEL,
  type Level,
  levelWords,
  type Review,
  type Screening,
  type ScreeningQuestion,
  type Suggestion,
  screeningQuestions,
} from "../api/reviews";
import { EditForm } from "./editing";
import { Select, TextArea } from "./form";
import { type Props, Theirs, useMerge } from "./reviewForms";
import { useOrganisation, useSignedIn } from "./signedIn";

const WORDS: Record<string, string> = {
  yes: "Yes",
  no: "No",
  none: "None of this",
  unknown: "I don’t know",
};

/** The same conditions as in the API, which drops what doesn't matter. This only hides it. */
function matters({ needs }: ScreeningQuestion, answers: Screening): boolean {
  const said = (name: string) => answers[name]?.[0];
  if (needs === "always") return true;
  if (said("is_ai") === "no" || said("in_eu") === "no" || said("excluded") === "yes") return false;
  return needs === "scope" || !["none", "unknown", undefined].includes(said("area"));
}

export function ScreeningForm(props: Props<Screening>) {
  const { fail } = useSignedIn();
  const { id } = useOrganisation();
  const [questions, setQuestions] = useState<ScreeningQuestion[]>();
  const [message, setMessage] = useState<string>();
  useEffect(() => {
    screeningQuestions(id).then(setQuestions, (reason) => setMessage(fail(reason).message));
  }, [id, fail]);
  if (!questions) return <p role="status">{message ?? "Loading the questions…"}</p>;
  return <Questions {...props} questions={questions} />;
}

// The form for two people at once compares words, so each answer becomes one word for it.
const flat = (answers: Screening) =>
  Object.fromEntries(Object.entries(answers).map(([name, chosen]) => [name, chosen.join(" ")]));
const unflat = (words: Record<string, string>): Screening =>
  Object.fromEntries(Object.entries(words).map(([name, text]) => [name, text.split(" ")]));

function Questions({ questions, ...props }: Props<Screening> & { questions: ScreeningQuestion[] }) {
  const [answers, setAnswers] = useState<Screening>(props.review.screening);
  const { save, theirs } = useMerge(
    {
      ...props,
      send: (words: Record<string, string>, based_on) => props.send(unflat(words), based_on),
    },
    (review) => flat(review.screening),
  );
  const shown = questions.filter((one) => matters(one, answers));
  const say = (name: string, value: string) =>
    value
      .split(" ")
      .map(
        (one) =>
          WORDS[one] ??
          questions.find((q) => q.id === name)?.options.find((option) => option.id === one)?.text,
      )
      .join("\n");
  return (
    <EditForm
      title="EU AI Act"
      save={() => save(flat(answers))}
      onSaved={props.onSaved}
      onCancel={props.onCancel}
    >
      {() => (
        <>
          <p className="text-stone">
            Answer for the way you really use it. “I don’t know” is fine: a reviewer then looks at
            it. You can save with gaps and finish later.
          </p>
          <Theirs
            words={theirs}
            labels={Object.fromEntries(questions.map((one) => [one.id, [one.text, ""]]))}
            say={say}
          />
          {shown.map((question) => (
            <Choice
              key={question.id}
              question={question}
              chosen={answers[question.id] ?? []}
              onChange={(chosen) => {
                const { [question.id]: _, ...rest } = answers;
                setAnswers(chosen.length > 0 ? { ...rest, [question.id]: chosen } : rest);
              }}
            />
          ))}
        </>
      )}
    </EditForm>
  );
}

function Choice({
  question,
  chosen,
  onChange,
}: {
  question: ScreeningQuestion;
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const many = question.options.length > 0;
  const note = `${question.id}-note`;
  const alone = many ? ["none", "unknown"] : ["yes", "no", "unknown"];
  const line = "flex min-h-11 cursor-pointer items-start gap-3 py-2";
  const box = "mt-1 size-5 shrink-0 accent-bone";
  return (
    <fieldset aria-describedby={note} className="border-walnut border-t pt-5">
      <legend className="float-left mb-1 w-full font-semibold">{question.text}</legend>
      <p id={note} className="clear-both text-[15px] text-stone">
        {question.help} {question.article}
      </p>
      <div className={`mt-2 ${many ? "grid" : "flex flex-wrap gap-x-8"}`}>
        {question.options.map(({ id, text }) => (
          <label key={id} className={line}>
            <input
              type="checkbox"
              className={box}
              checked={chosen.includes(id)}
              onChange={(event) => {
                const others = chosen.filter((one) => one !== id && !alone.includes(one));
                onChange(event.target.checked ? [...others, id] : others);
              }}
            />
            {text}
          </label>
        ))}
        {alone.map((id) => (
          <label key={id} className={line}>
            <input
              // Next to checkboxes, a radio button couldn't be taken back.
              type={many ? "checkbox" : "radio"}
              name={many ? undefined : question.id}
              className={box}
              checked={chosen.includes(id)}
              onChange={(event) => onChange(event.target.checked ? [id] : [])}
            />
            {WORDS[id]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A reviewer confirms the suggestion, or chooses another level and says why. */
export function ClassifyForm({
  suggestion,
  send,
  onSaved,
  onCancel,
}: {
  suggestion: Suggestion;
  send: (body: { level: Level; reason: string }) => Promise<Review>;
  onSaved: (review: Review) => void;
  onCancel: () => void;
}) {
  const [level, setLevel] = useState<Level | "">(
    suggestion.level === "unclear" ? "" : suggestion.level,
  );
  const [reason, setReason] = useState("");
  const other = level !== suggestion.level;
  return (
    <EditForm
      title="Confirm the level"
      button="Confirm"
      // The browser doesn't send the form without a level.
      save={() => send({ level: level as Level, reason })}
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(error) => (
        <>
          <p>
            Suggested from the answers: <strong>{levelWords(suggestion.level)[0]}</strong>. Read the
            answers and the description first. You decide, not Countersign.
          </p>
          <Select
            label="Level under the EU AI Act"
            hint={level ? LEVEL[level][1] : undefined}
            required
            value={level}
            error={error?.fields.level}
            onChange={(event) => setLevel(event.target.value as Level)}
          >
            {!level && <option value="">Choose one</option>}
            {Object.entries(LEVEL).map(([name, [label]]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </Select>
          <TextArea
            label={other ? "Why you chose another level" : "Note"}
            hint={
              other
                ? "This stays in the decision record."
                : "Optional. This stays in the decision record."
            }
            required={other}
            maxLength={2000}
            rows={4}
            value={reason}
            error={error?.fields.reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </>
      )}
    </EditForm>
  );
}
