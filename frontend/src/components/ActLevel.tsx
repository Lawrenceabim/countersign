import { type Classification, levelWords, plainDay, type Suggestion } from "../api/reviews";
import { Fact } from "./editing";
import { LevelStack } from "./LevelStack";

/** The level, and who says so. A suggestion always looks like one. */
export function Levels({ found }: { found: Classification }) {
  const { confirmed } = found;
  const [name, meaning] = levelWords(confirmed?.level ?? found.level);
  return (
    <>
      <div className="mt-6 mb-7">
        <LevelStack level={confirmed?.level ?? found.level} confirmed={!!confirmed} />
      </div>
      <p className="text-stone">{confirmed ? "Confirmed level" : "Suggested level"}</p>
      <p className={`font-display text-2xl ${confirmed ? "" : "text-copper"}`}>{name}</p>
      <p className="mt-1 text-stone">{meaning}</p>
      {confirmed ? (
        <div className="mt-4 border-bone border-l-2 pl-4">
          <p>
            Confirmed by {confirmed.by}
            {confirmed.level !== found.level && `. Suggested was: ${levelWords(found.level)[0]}`}
          </p>
          {confirmed.reason && (
            <p className="mt-1 whitespace-pre-line break-words">{confirmed.reason}</p>
          )}
        </div>
      ) : (
        <p className="mt-3">This comes from the answers. A reviewer has to confirm it.</p>
      )}
    </>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/** The rules that apply, what is still unknown, and the duties that follow. */
export function WhyLevel({ found }: { found: Classification }) {
  return (
    <div className="mt-7 grid gap-7">
      {found.findings.length > 0 && (
        <div>
          <h3 className="font-semibold">Why</h3>
          <ul className="mt-2 grid gap-2">
            {found.findings.map((one) => (
              <li key={one.article + one.text}>
                {one.text} <span className="text-stone">{one.article}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {found.open.length > 0 && (
        <div>
          <h3 className="font-semibold">Still unknown</h3>
          <ul className="mt-2 grid gap-2 text-copper">
            {found.open.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </div>
      )}
      {found.notes.map((note) => (
        <p key={note} className="border-copper border-l-2 pl-4">
          {note}
        </p>
      ))}
      {found.duties.length > 0 && (
        <details>
          <summary className="inline-flex min-h-8 cursor-pointer items-center font-semibold underline underline-offset-4">
            What it asks of you ({found.duties.length})
          </summary>
          <ul className="mt-3 border-walnut border-t">
            {found.duties.map((duty) => (
              <li key={duty.article + duty.text} className="border-walnut border-b py-3">
                <p>{duty.text}</p>
                <p className="text-[15px] text-stone">
                  {duty.article}, {duty.since > today() ? "from" : "since"} {plainDay(duty.since)}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="text-[15px] text-stone">
        From the{" "}
        <a href={found.source} className="underline underline-offset-4">
          text of the law
        </a>{" "}
        as of {plainDay(found.text_of)}, in our own words. This is not legal advice.
      </p>
    </div>
  );
}

export function Answered({ answers }: { answers: Suggestion["answers"] }) {
  return (
    <details className="mt-3">
      <summary className="inline-flex min-h-8 cursor-pointer items-center font-semibold underline underline-offset-4">
        Questions and answers
      </summary>
      <dl className="mt-3 border-walnut border-t">
        {answers.map(({ question, answer }) => (
          <Fact key={question} name={question} empty="Not answered">
            {answer}
          </Fact>
        ))}
      </dl>
    </details>
  );
}
