import { type ReactNode, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { ApiError } from "../api/client";
import {
  ALL_QUESTIONS,
  type DecisionRecord,
  decisionRecord,
  LEVEL,
  levelWords,
  plainDay,
  QUESTIONS,
  SAFEGUARD,
  SEVERITY,
  standing,
} from "../api/reviews";
import { ALL_PARTS, PARTS, STAGES } from "../api/systems";
import { FormMessage, linkButton, primaryButton } from "../components/form";
import { Notice } from "../components/Layout";
import { LevelStack } from "../components/LevelStack";
import { PageHeading } from "../components/PageHeading";
import { useOrganisation, useSignedIn } from "../components/signedIn";

const moment = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });
const at = (time: string) => moment.format(new Date(time));

/** The record of one decision. It looks like paper, because people print it and file it. */
export function DecisionPage() {
  const { fail } = useSignedIn();
  const { id, name } = useOrganisation();
  const { reviewId = "" } = useParams();
  const [record, setRecord] = useState<DecisionRecord>();
  const [error, setError] = useState<ApiError>();

  useEffect(() => {
    decisionRecord({ organisation_id: id, review_id: reviewId }).then(setRecord, (reason) =>
      setError(fail(reason)),
    );
  }, [id, reviewId, fail]);

  if (error)
    return error.status === 404 ? (
      <Notice title="Not found">There is no such decision in {name}.</Notice>
    ) : (
      <FormMessage>{error.message}</FormMessage>
    );
  if (!record) return null;
  const now = standing(record);
  return (
    <>
      <div className="print:hidden">
        <Link to=".." relative="path" className={`${linkButton} mb-3 text-stone`}>
          The review
        </Link>
        <PageHeading above={name}>Decision record</PageHeading>
      </div>
      {!record.intact && (
        <p role="alert" className="mt-6 border-copper border-l-2 pl-4 print:text-black">
          This record was changed after the decision, outside Countersign. Don’t rely on it.
        </p>
      )}
      <div className="mt-6 flex max-w-4xl flex-wrap items-center justify-between gap-5 print:mt-0 print:mb-6 print:text-black">
        <p className={now.open ? "text-copper text-lg print:text-black" : "text-lg"}>
          Today: {now.words}
          {record.standing === "changed" && `. This is about version ${record.version}`}
        </p>
        <button
          type="button"
          className={`${primaryButton} print:hidden`}
          onClick={() => window.print()}
        >
          Print or save as PDF
        </button>
      </div>
      <Paper record={record} />
    </>
  );
}

function Paper({ record: { basis, digest } }: { record: DecisionRecord }) {
  const { system, description, assessment } = basis;
  return (
    <article className="mt-8 max-w-4xl bg-bone p-6 text-ink sm:p-12 print:mt-0 print:max-w-none print:bg-white print:p-0 print:text-black">
      <p>{basis.organisation}</p>
      <h2 className="mt-1 break-words text-4xl">{system.name}</h2>
      <p className="mt-5 text-xl">
        {basis.valid_until ? `Approved until ${plainDay(basis.valid_until)}.` : "Rejected."}
      </p>
      <p className="mt-3 whitespace-pre-line break-words text-lg leading-relaxed">{basis.reason}</p>
      {!!basis.conditions?.length && (
        <Part title="On these conditions">
          <ol className="border-ink/25 border-t">
            {basis.conditions.map((one) => (
              <li
                key={one.text + one.due}
                className="break-inside-avoid border-ink/25 border-b py-2.5"
              >
                <p className="break-words font-semibold">{one.text}</p>
                <p className="break-words">
                  {one.person}, until {plainDay(one.due)}
                </p>
              </li>
            ))}
          </ol>
        </Part>
      )}
      <div className="mt-9 grid gap-7 sm:grid-cols-2 print:grid-cols-2">
        <Signature name={basis.submitted_by}>
          Sent it for review, {at(basis.submitted_at)}
        </Signature>
        <Signature name={basis.decided_by}>
          {basis.outcome === "approved" ? "Approved it" : "Rejected it"}, {at(basis.decided_at)}
        </Signature>
      </div>

      <Part title="The system">
        <Lines
          lines={[
            ["Stage", STAGES[system.stage]],
            ["In use since", system.in_use_since && plainDay(system.in_use_since)],
            ["Owner", system.owner],
            ...ALL_PARTS.map((part): Line => [PARTS[part][0], description[part]]),
          ]}
        />
        <p className="mt-3 text-[15px]">
          Version {description.number} of the description, saved by {description.created_by} on{" "}
          {at(description.created_at)}.
        </p>
      </Part>
      <Part title="Assessment">
        <Lines lines={ALL_QUESTIONS.map((one): Line => [QUESTIONS[one][0], assessment[one]])} />
      </Part>
      {basis.classification && <ActPart found={basis.classification} />}
      {!!assessment.safeguards?.length && (
        <Part title="Safeguards">
          <ul className="border-ink/25 border-t">
            {assessment.safeguards.map((one) => (
              <li key={one.id} className="break-inside-avoid border-ink/25 border-b py-3">
                <p>
                  <strong className="font-semibold">{one.name}:</strong>{" "}
                  {one.status && SAFEGUARD[one.status].toLowerCase()}
                </p>
                <p className="whitespace-pre-line break-words">{one.note}</p>
                {one.status === "in_place" && one.evidence.length === 0 && (
                  <p className="text-[15px]">No evidence provided</p>
                )}
                {one.evidence.map(({ title, url }) => (
                  <p key={title + url} className="break-words text-[15px]">
                    Evidence: {title},{" "}
                    <a href={url} rel="noreferrer" className="break-all underline">
                      {url}
                    </a>
                  </p>
                ))}
                <p className="text-[15px]">Helps address: {one.helps.join("; ")}</p>
              </li>
            ))}
          </ul>
        </Part>
      )}
      <Part title="Risks">
        <ol className="border-ink/25 border-t">
          {assessment.risks.map((risk, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a record never changes
            <li key={i} className="break-inside-avoid border-ink/25 border-b py-3">
              <p className="whitespace-pre-line break-words font-semibold">{risk.harm}</p>
              <p className="break-words">
                {SEVERITY[risk.severity][0]}. Who could be harmed: {risk.who}
              </p>
              <p className="mt-1 whitespace-pre-line break-words">
                {risk.treatment
                  ? `What is done: ${risk.treatment}`
                  : "Nothing was done about it yet."}
              </p>
            </li>
          ))}
        </ol>
      </Part>
      <Part title="About this record">
        <p>
          It shows everything as it was at the moment of the decision, and can’t be changed.
          {!basis.classification &&
            " Nobody had confirmed the level of the system under the EU AI Act."}
        </p>
        <p className="mt-3 break-all text-[15px]">Fingerprint (SHA-256): {digest}</p>
      </Part>
    </article>
  );
}

function ActPart({ found }: { found: NonNullable<DecisionRecord["basis"]["classification"]> }) {
  const { confirmed } = found;
  return (
    <Part title="EU AI Act">
      {confirmed && (
        <>
          <p className="text-lg">
            {LEVEL[confirmed.level][0]}, confirmed by {confirmed.by} on {at(confirmed.at)}.
          </p>
          <div className="my-5 break-inside-avoid">
            <LevelStack paper confirmed level={confirmed.level} />
          </div>
          {confirmed.level !== found.level && (
            <p>Countersign had suggested: {levelWords(found.level)[0]}.</p>
          )}
          {confirmed.reason && (
            <p className="mt-2 whitespace-pre-line break-words">{confirmed.reason}</p>
          )}
        </>
      )}
      <div className="mt-4">
        <Lines wide lines={found.answers.map(({ question, answer }): Line => [question, answer])} />
      </div>
      {found.duties.length > 0 && (
        <>
          <p className="mt-6 mb-2 break-after-avoid font-semibold">What it asks of the user</p>
          <ul className="border-ink/25 border-t">
            {found.duties.map((duty) => (
              <li
                key={duty.article + duty.text}
                className="break-inside-avoid border-ink/25 border-b py-2.5"
              >
                {duty.text}{" "}
                <span className="text-[15px]">
                  {duty.article}, from {plainDay(duty.since)}.
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {found.notes.map((note) => (
        <p key={note} className="mt-3">
          {note}
        </p>
      ))}
      <p className="mt-3 text-[15px]">
        From the text of the law as of {plainDay(found.text_of)}, in our own words. This is not
        legal advice.
      </p>
    </Part>
  );
}

function Signature({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="break-inside-avoid">
      <p className="break-words font-display text-2xl">{name}</p>
      <p className="mt-1.5 border-ink border-t pt-1.5 text-[15px]">{children}</p>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h3 className="mb-3 break-after-avoid font-display text-2xl">{title}</h3>
      {children}
    </section>
  );
}

type Line = [name: string, value: string | null];

/** `wide` is for questions, which are longer than their answers. */
function Lines({ lines, wide }: { lines: Line[]; wide?: boolean }) {
  const columns = wide
    ? "sm:grid-cols-[1.3fr_1fr] print:grid-cols-[1.3fr_1fr]"
    : "sm:grid-cols-[11rem_1fr] print:grid-cols-[11rem_1fr]";
  return (
    <dl className="border-ink/25 border-t">
      {lines.map(([name, value]) => (
        <div
          key={name}
          className={`grid break-inside-avoid gap-x-5 border-ink/25 border-b py-2.5 ${columns}`}
        >
          <dt className="font-semibold">{name}</dt>
          <dd className="whitespace-pre-line break-words">{value || "Not recorded"}</dd>
        </div>
      ))}
    </dl>
  );
}
