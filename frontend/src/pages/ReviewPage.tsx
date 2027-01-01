import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "../api/client";
import {
  ALL_QUESTIONS,
  type Answers,
  addRisk,
  answerScreening,
  changedSince,
  changeRisk,
  classify,
  completeCondition,
  decide,
  levelWords,
  review as load,
  plainDay,
  QUESTIONS,
  type Review,
  type Risk,
  removeRisk,
  returnReview,
  SEVERITY,
  STATES,
  type Step,
  setSafeguard,
  setSafeguards,
  submitReview,
  withdrawReview,
  writeAnswers,
} from "../api/reviews";
import { ALL_PARTS, PARTS } from "../api/systems";
import { Answered, Levels, WhyLevel } from "../components/ActLevel";
import { ApproveForm } from "../components/ApproveForm";
import { Still } from "../components/Art";
import { Conditions } from "../components/Conditions";
import { EditForm, Fact } from "../components/editing";
import { FormMessage, linkButton, primaryButton, quietButton } from "../components/form";
import { Notice } from "../components/Layout";
import { PageHeading } from "../components/PageHeading";
import { AnswersForm, NoteForm, RiskForm } from "../components/reviewForms";
import { Filled, SafeguardForm, SafeguardsForm, SafeguardWords } from "../components/Safeguards";
import { ClassifyForm, ScreeningForm } from "../components/screeningForms";
import { useOrganisation, useSignedIn } from "../components/signedIn";

const moment = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

type Editing =
  | {
      what:
        | "answers"
        | "screening"
        | "classify"
        | "new risk"
        | "safeguards"
        | "return"
        | "withdraw"
        | "approve"
        | "reject";
    }
  | { what: "risk" | "remove"; risk: string }
  | { what: "safeguard" | "condition"; of: string };

export function ReviewPage() {
  const { fail } = useSignedIn();
  const { id, name } = useOrganisation();
  const { reviewId = "" } = useParams();
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState<ApiError>();
  const [editing, setEditing] = useState<Editing>();
  const [done, setDone] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const status = useRef<HTMLDivElement>(null);

  useEffect(() => {
    load({ organisation_id: id, review_id: reviewId }).then(setReview, (reason) =>
      setError(fail(reason)),
    );
  }, [id, reviewId, fail]);

  if (error)
    return error.status === 404 ? (
      <Notice title="Not found">There is no such review in {name}.</Notice>
    ) : (
      <FormMessage>{error.message}</FormMessage>
    );
  if (!review) return null;

  const ids = { organisation_id: id, review_id: review.id };
  const offers = (move: Review["moves"][number]) => !editing && review.moves.includes(move);
  const reload = async () => {
    const now = await load(ids);
    setReview(now);
    return now;
  };
  const close = () => {
    setEditing(undefined);
    status.current?.focus();
  };
  const edit = (what: Editing) => {
    setDone(undefined);
    setProblem(undefined);
    setEditing(what);
  };
  const saved = (words: string) => (now: Review) => {
    setReview(now);
    setDone(words);
    close();
  };
  /** For a step that concerns the whole page. If the page is out of date, they read it first. */
  const act = async (step: (based_on: number) => Promise<Review>) => {
    try {
      return await step(review.revision);
    } catch (reason) {
      if (!(reason instanceof ApiError) || reason.code !== "outdated") throw reason;
      await reload();
      throw new ApiError(
        409,
        "Somebody changed this while it was on your screen. You now see the latest. Read it, then try again.",
      );
    }
  };
  async function submit() {
    if (!review) return;
    setBusy(true);
    setDone(undefined);
    setProblem(undefined);
    try {
      const version = review.description.number;
      const send = (based_on: number) => submitReview(ids, { based_on, version });
      saved("Sent. You’ll see the answer here.")(await act(send));
    } catch (reason) {
      setProblem(fail(reason).message);
    }
    setBusy(false);
  }
  const form = { review, reload, onCancel: close };
  const left = leftOf(review);

  return (
    <>
      <Link
        to={`/organisations/${id}/systems/${review.system_id}`}
        className={`${linkButton} mb-3 break-words text-stone`}
      >
        {review.system_name}
      </Link>
      <PageHeading above={name}>{`Review of ${review.system_name}`}</PageHeading>
      <div
        ref={status}
        tabIndex={-1}
        role="status"
        className="mt-5 outline-none not-empty:border-bone not-empty:border-l-2 not-empty:pl-4"
      >
        {done}
      </div>
      <div className="mt-8 grid gap-14 lg:grid-cols-[1fr_1.7fr] lg:gap-20">
        <div className="min-w-0">
          {editing?.what === "return" ? (
            <NoteForm
              title="Ask for changes"
              button="Send back"
              label="What is missing or unclear"
              hint="The owner reads this and can then edit the assessment again."
              required
              send={(note) => act((based_on) => returnReview(ids, { based_on, note }))}
              onSaved={saved("Sent back to the owner.")}
              onCancel={close}
            />
          ) : editing?.what === "approve" ? (
            <ApproveForm
              review={review}
              send={(body) =>
                act((based_on) => decide(ids, { ...body, outcome: "approved", based_on }))
              }
              onSaved={saved("Approved.")}
              onCancel={close}
            />
          ) : editing?.what === "reject" ? (
            <NoteForm
              title={`Reject ${review.system_name}`}
              button="Reject"
              label="Why it may not be used"
              hint="This is final and ends the review. If something is only missing, ask for changes instead."
              required
              send={(reason) =>
                act((based_on) =>
                  decide(ids, {
                    outcome: "rejected",
                    reason,
                    valid_until: null,
                    conditions: [],
                    based_on,
                  }),
                )
              }
              onSaved={saved("Rejected.")}
              onCancel={close}
            />
          ) : editing?.what === "withdraw" ? (
            <NoteForm
              title="Withdraw this review"
              button="Withdraw"
              label="Why"
              hint="Optional. The review stays readable, but nobody can continue it. You can start a new one."
              send={(note) => act((based_on) => withdrawReview(ids, { based_on, note }))}
              onSaved={saved("Withdrawn.")}
              onCancel={close}
            />
          ) : (
            // What to do next stays in view beside the long part, if the window is high enough.
            <div className="lg:[@media(min-height:42rem)]:sticky lg:top-8">
              <section>
                <h2 className="text-3xl">{STATES[review.state]}</h2>
                <Situation review={review} onOpen={offers("edit") ? edit : undefined} />
                <FormMessage>{problem}</FormMessage>
                {offers("submit") && (
                  <button
                    type="button"
                    className={`mt-6 ${primaryButton}`}
                    disabled={busy || review.missing.length > 0}
                    onClick={submit}
                  >
                    {busy ? "Sending…" : "Send for review"}
                  </button>
                )}
                <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3">
                  {offers("approve") && (
                    <button
                      type="button"
                      className={primaryButton}
                      onClick={() => edit({ what: "approve" })}
                    >
                      Approve
                    </button>
                  )}
                  {offers("reject") && (
                    <button
                      type="button"
                      className={quietButton}
                      onClick={() => edit({ what: "reject" })}
                    >
                      Reject
                    </button>
                  )}
                  {offers("return") && (
                    <button
                      type="button"
                      className={review.moves.includes("reject") ? linkButton : primaryButton}
                      onClick={() => edit({ what: "return" })}
                    >
                      Ask for changes
                    </button>
                  )}
                </div>
                {offers("withdraw") && (
                  <div className="mt-4">
                    <button
                      type="button"
                      className={linkButton}
                      onClick={() => edit({ what: "withdraw" })}
                    >
                      Withdraw this review
                    </button>
                  </div>
                )}
              </section>
              <div className="mt-8">
                <Still name="scales" />
              </div>
            </div>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-14">
          {review.conditions.length > 0 && (
            <Conditions
              conditions={review.conditions}
              editing={editing?.what === "condition" ? editing.of : undefined}
              onEdit={editing ? undefined : (of) => edit({ what: "condition", of })}
              send={(of, body) => completeCondition(id, of, body)}
              onSaved={saved("Recorded as done.")}
              onCancel={close}
            />
          )}
          {editing?.what === "answers" ? (
            <AnswersForm
              {...form}
              send={(answers, based_on) => writeAnswers(ids, { ...answers, based_on })}
              onSaved={saved("Saved the assessment.")}
            />
          ) : (
            <section>
              <h2 className="text-3xl">Assessment</h2>
              <AnswerList answers={review} />
              {offers("edit") && (
                <button
                  type="button"
                  className={linkButton}
                  onClick={() => edit({ what: "answers" })}
                >
                  {review.missing.some((part) => part in QUESTIONS)
                    ? "Write the assessment"
                    : "Edit the assessment"}
                </button>
              )}
            </section>
          )}
          {editing?.what === "screening" ? (
            <ScreeningForm
              {...form}
              send={(answers, based_on) => answerScreening(ids, { answers, based_on })}
              onSaved={saved("Saved the answers about the EU AI Act.")}
            />
          ) : editing?.what === "classify" && review.classification ? (
            <ClassifyForm
              suggestion={review.classification}
              send={(body) => act((based_on) => classify(ids, { ...body, based_on }))}
              onSaved={saved("Confirmed the level under the EU AI Act.")}
              onCancel={close}
            />
          ) : (
            <section>
              <h2 className="text-3xl">EU AI Act</h2>
              {review.classification ? (
                <>
                  <Levels found={review.classification} />
                  {offers("classify") && (
                    <button
                      type="button"
                      className={`mt-5 ${review.classification.confirmed ? linkButton : primaryButton}`}
                      onClick={() => edit({ what: "classify" })}
                    >
                      {review.classification.confirmed ? "Change the level" : "Confirm the level"}
                    </button>
                  )}
                  <WhyLevel found={review.classification} />
                  <Answered answers={review.classification.answers} />
                </>
              ) : (
                <p className="mt-4 text-copper text-lg">No questions answered yet</p>
              )}
              {offers("edit") && (
                <button
                  type="button"
                  className={linkButton}
                  onClick={() => edit({ what: "screening" })}
                >
                  {review.missing.includes("screening")
                    ? "Answer the questions"
                    : "Change the answers"}
                </button>
              )}
            </section>
          )}
          {editing?.what === "safeguards" ? (
            <SafeguardsForm
              {...form}
              send={(safeguards, based_on) => setSafeguards(ids, { safeguards, based_on })}
              onSaved={saved("Saved the safeguards.")}
            />
          ) : review.safeguards.length > 0 ? (
            <section>
              <h2 className="text-3xl">Safeguards</h2>
              <p className="mt-2 text-stone">
                The answers about the EU AI Act decide which ones are asked for. What each one helps
                to address is our own reading.
              </p>
              {left > 0 && (
                <div className="mt-5">
                  <Filled
                    count={review.safeguards.length - left}
                    of={review.safeguards.length}
                    words="filled in"
                  />
                </div>
              )}
              {offers("edit") && left > 1 && (
                <button
                  type="button"
                  className={`mt-5 ${primaryButton}`}
                  onClick={() => edit({ what: "safeguards" })}
                >
                  Fill in {left} on one page
                </button>
              )}
              <ul className="mt-6 border-walnut border-t">
                {review.safeguards.map((one) => (
                  <li
                    key={one.id}
                    className={`border-walnut border-b ${
                      one.status || editing ? "py-5" : "flex items-center gap-6 py-2"
                    }`}
                  >
                    {editing?.what === "safeguard" && editing.of === one.id ? (
                      <SafeguardForm
                        {...form}
                        saved={one}
                        send={(value, based_on) =>
                          setSafeguard(ids, { ...value, control: one.id, based_on })
                        }
                        onSaved={saved(`Saved: ${one.name}.`)}
                      />
                    ) : (
                      <>
                        <SafeguardWords safeguard={one} />
                        {offers("edit") && (
                          <button
                            type="button"
                            className={linkButton}
                            aria-label={`${one.status ? "Change" : "Fill in"}: ${one.name}`}
                            onClick={() => edit({ what: "safeguard", of: one.id })}
                          >
                            {one.status ? "Change" : "Fill in"}
                          </button>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <h2 className="text-3xl">Risks</h2>
            {review.risks.length === 0 && editing?.what !== "new risk" && (
              <p className="mt-4 text-copper text-lg">No risks recorded</p>
            )}
            {review.risks.length > 0 && (
              <ul className="mt-5 border-walnut border-t">
                {review.risks.map((risk) => {
                  const open = editing && "risk" in editing && editing.risk === risk.id;
                  if (open && editing.what === "risk")
                    return (
                      <li key={risk.id} className="py-5">
                        <RiskForm
                          {...form}
                          saved={risk}
                          send={(value, based_on) =>
                            changeRisk(ids, risk.id, { ...value, based_on })
                          }
                          onSaved={saved("Changed the risk.")}
                        />
                      </li>
                    );
                  return (
                    <li key={risk.id} className="border-walnut border-b py-5">
                      <RiskWords risk={risk} />
                      {open && editing.what === "remove" && (
                        <div className="mt-4">
                          <EditForm
                            title="Remove this risk?"
                            button="Remove"
                            save={() => act((based_on) => removeRisk(ids, risk.id, { based_on }))}
                            onSaved={saved("Removed the risk.")}
                            onCancel={close}
                          >
                            {() => <p>It will be gone from this draft.</p>}
                          </EditForm>
                        </div>
                      )}
                      {offers("edit") && (
                        <div className="mt-1 flex gap-7">
                          <button
                            type="button"
                            className={linkButton}
                            aria-label={`Edit the risk: ${risk.harm}`}
                            onClick={() => edit({ what: "risk", risk: risk.id })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={linkButton}
                            aria-label={`Remove the risk: ${risk.harm}`}
                            onClick={() => edit({ what: "remove", risk: risk.id })}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {editing?.what === "new risk" && (
              <div className="mt-5">
                <RiskForm
                  {...form}
                  send={(value, based_on) => addRisk(ids, { ...value, based_on })}
                  onSaved={saved("Added the risk.")}
                />
              </div>
            )}
            {offers("edit") && (
              <button
                type="button"
                className={linkButton}
                onClick={() => edit({ what: "new risk" })}
              >
                Add a risk
              </button>
            )}
          </section>
          <section>
            <h2 className="text-3xl">The system</h2>
            <p className="mt-2 text-stone">
              Version {review.description.number} of its description, saved by{" "}
              {review.description.created_by}.
            </p>
            <dl className="mt-5 border-walnut border-t">
              {ALL_PARTS.map((part) => (
                <Fact key={part} name={PARTS[part][0]}>
                  {review.description[part]}
                </Fact>
              ))}
            </dl>
          </section>
          <History review={review} />
        </div>
      </div>
    </>
  );
}

/** What is going on, and what this person or somebody else has to do next. */
function Situation({ review, onOpen }: { review: Review; onOpen?: (what: Editing) => void }) {
  const { id, allowed_actions } = useOrganisation();
  const last = review.steps[0];
  const owner = review.owner?.name;
  const say = (text: ReactNode) => <p className="mt-4 max-w-[46ch] text-stone">{text}</p>;
  if (review.state === "withdrawn")
    return say(`${last?.by} withdrew this review. It stays here for the record.`);
  if (review.decision)
    return (
      <>
        <p className="mt-4 text-lg">
          {review.decision.valid_until
            ? `Approved until ${plainDay(review.decision.valid_until)}`
            : "Rejected"}
        </p>
        <p className="text-stone">By {last?.by}</p>
        <Link to={`/organisations/${id}/reviews/${review.id}/decision`} className={linkButton}>
          Open the decision record
        </Link>
      </>
    );
  if (review.state === "in_review")
    return (
      <>
        {say(
          `${last?.by} sent this on ${moment.format(new Date(last?.created_at ?? 0))}. Nobody can edit it while it’s being read.`,
        )}
        {review.latest_version > review.description.number && (
          <p className="mt-4 max-w-[46ch] border-copper border-l-2 pl-4">
            The system has changed since. This review is about version {review.description.number}{" "}
            of its description, and the latest is version {review.latest_version}. It can’t be
            approved like this. Ask for changes, so that the owner sends the new one.
          </p>
        )}
        {say(levelStep(review))}
        {!owner && say("Nobody looks after this system, so it can’t be approved.")}
        {allowed_actions.includes("decide_review") &&
          !review.moves.includes("reject") &&
          say("You look after this system or sent it, so somebody else has to decide.")}
      </>
    );
  return (
    <>
      {review.state === "changes_requested" && last && (
        <figure className="mt-4 border-bone border-l-2 pl-4">
          <blockquote className="whitespace-pre-line break-words">{last.note}</blockquote>
          <figcaption className="mt-2 text-stone">
            {last.by}, {moment.format(new Date(last.created_at))}
          </figcaption>
        </figure>
      )}
      {review.missing.length > 0 && (
        <>
          {say("Still needed before it can be sent:")}
          <ul className="mt-2 grid gap-1 text-copper">
            {review.missing.map((part) => (
              <li key={part}>
                {onOpen ? (
                  <button
                    type="button"
                    className={`${linkButton} text-left`}
                    onClick={() => onOpen(formFor(part, review))}
                  >
                    {stillNeeded(part, review)}
                  </button>
                ) : (
                  stillNeeded(part, review)
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {!review.moves.includes("submit") &&
        say(
          owner
            ? `Only the owner, ${owner}, can send it for review.`
            : "This system has no owner, so nobody can send it. Name one on the page of the system.",
        )}
    </>
  );
}

const leftOf = ({ safeguards }: Review) => safeguards.filter((one) => !one.status).length;

type Missing = Review["missing"][number];
function stillNeeded(part: Missing, review: Review): string {
  if (part === "risks") return "At least one risk";
  if (part === "screening") return "All questions about the EU AI Act";
  if (part !== "safeguards") return QUESTIONS[part][0];
  // Not "10 of 13": people read that as 10 that are done.
  const left = leftOf(review);
  return `${left} ${left === 1 ? "safeguard" : "safeguards"} still to fill in`;
}
/** The form where somebody fills in what is missing. */
function formFor(part: Missing, { safeguards }: Review): Editing {
  if (part === "risks") return { what: "new risk" };
  if (part === "screening") return { what: "screening" };
  if (part !== "safeguards") return { what: "answers" };
  const empty = safeguards.filter((one) => !one.status);
  return empty.length === 1 && empty[0]
    ? { what: "safeguard", of: empty[0].id }
    : { what: "safeguards" };
}

/** What the level means for the next step. */
function levelStep({ classification: found }: Review): string {
  if (!found)
    return "There were no questions about the EU AI Act when this was sent. Ask for changes, so that the owner answers them.";
  if (!found.confirmed)
    return "A reviewer has to confirm the level under the EU AI Act before anyone can approve it.";
  if (found.confirmed.level === "prohibited")
    return `${found.confirmed.by} found that this is a prohibited practice, so it can’t be approved.`;
  return `${found.confirmed.by} confirmed the level under the EU AI Act, so an approver can decide.`;
}

export function AnswerList({ answers }: { answers: Answers }) {
  return (
    <dl className="mt-5 border-walnut border-t">
      {ALL_QUESTIONS.map((one) => (
        <Fact key={one} name={QUESTIONS[one][0]} empty="Not answered">
          {answers[one]}
        </Fact>
      ))}
    </dl>
  );
}

function RiskWords({ risk }: { risk: Risk }) {
  return (
    <>
      <p className="whitespace-pre-line break-words font-semibold text-lg">{risk.harm}</p>
      <p className="mt-1 break-words text-stone">
        {SEVERITY[risk.severity][0]}. Who could be harmed: {risk.who}
      </p>
      <p className="mt-2 whitespace-pre-line break-words">
        {risk.treatment || <span className="text-copper">Nothing is done about it yet</span>}
      </p>
    </>
  );
}

const DONE = {
  submitted: "Sent for review",
  returned: "Sent back",
  withdrawn: "Withdrawn",
  decided: "Decided",
};

function History({ review: { steps, created_at, started_by } }: { review: Review }) {
  return (
    <section>
      <h2 className="text-3xl">History</h2>
      <ol className="mt-5 border-walnut border-t">
        {steps.map((step, i) => (
          <Entry
            key={step.number}
            step={step}
            before={steps.slice(i + 1).find((one) => one.kind === "submitted")}
          />
        ))}
        <li className="border-walnut border-b py-4">
          <p className="font-semibold">Started</p>
          <p className="text-stone">
            {started_by}, {moment.format(new Date(created_at))}
          </p>
        </li>
      </ol>
    </section>
  );
}

/** `before` is the submission before this step, to show what is new since then. */
function Entry({ step, before }: { step: Step; before?: Step }) {
  const changed = step.content && before ? changedSince(step, before) : undefined;
  return (
    <li className="border-walnut border-b py-4">
      <p className="font-semibold">{DONE[step.kind]}</p>
      <p className="text-stone">
        {step.by}, {moment.format(new Date(step.created_at))}
      </p>
      {step.note && <p className="mt-1 whitespace-pre-line break-words">{step.note}</p>}
      {changed && (
        <p className="mt-1">
          {changed.length > 0
            ? `New since the last time: ${changed.join(", ")}`
            : "Nothing changed since the last time"}
        </p>
      )}
      {step.content && (
        <details className="mt-1">
          <summary className="inline-flex min-h-8 cursor-pointer items-center underline underline-offset-4">
            What was sent
          </summary>
          <div className="mt-3 bg-night p-5">
            <p className="text-stone">With version {step.version} of the description.</p>
            <AnswerList answers={step.content} />
            {step.content.classification && (
              <>
                <p className="mt-5 font-semibold">
                  Suggested level: {levelWords(step.content.classification.level)[0]}
                </p>
                <Answered answers={step.content.classification.answers} />
                <ul className="mt-5 border-walnut border-t">
                  {step.content.safeguards?.map((one) => (
                    <li key={one.id} className="border-walnut border-b py-5">
                      <SafeguardWords safeguard={one} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            <ul>
              {step.content.risks.map((risk, i) => (
                // The list of a submission never changes.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above
                <li key={i} className="border-walnut border-b py-5">
                  <RiskWords risk={risk} />
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </li>
  );
}
