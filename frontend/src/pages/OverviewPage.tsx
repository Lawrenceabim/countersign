import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { type AuditEvent, actorName, auditEvents, describe } from "../api/audit";
import {
  type Condition,
  decidedReviews,
  openConditions,
  plainDay,
  type ReviewRow,
  reviews,
  standing,
} from "../api/reviews";
import { type SystemRow, systems } from "../api/systems";
import { Filler } from "../components/Art";
import { FormMessage, linkButton } from "../components/form";
import { PageHeading } from "../components/PageHeading";
import { useOrganisation, useSignedIn } from "../components/signedIn";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });
const moment = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
const SOON = 30 * 24 * 60 * 60 * 1000;

type Item = { key: string; name: string; to: string; words: string };
type Group = { title: string; why: string; items: Item[] };

/** Only what somebody has to act on. Each line is a record and leads to it. */
export function attention(
  all: SystemRow[],
  rows: ReviewRow[],
  conditions: Condition[] = [],
  today = Date.now(),
): Group[] {
  const live = all.filter((one) => one.stage !== "retired");
  const decided = decidedReviews(rows);
  const line = (one: SystemRow, words: string): Item => ({
    key: one.id,
    name: one.name,
    to: `../systems/${one.id}`,
    words,
  });
  const endsSoon = (date: string | null | undefined) =>
    !!date && new Date(`${date}T00:00`).getTime() - today < SOON;

  const again = live.flatMap((one) => {
    const decision = decided.get(one.id)?.decision;
    if (!decision?.valid_until) return [];
    // Its condition has a line of its own.
    if (decision.standing === "overdue") return [];
    if (standing(decision).open) return [line(one, standing(decision).words)];
    return endsSoon(decision.valid_until)
      ? [line(one, `Approval ends on ${plainDay(decision.valid_until)}`)]
      : [];
  });
  const used = live.flatMap((one) => {
    if (one.stage !== "in_use") return [];
    const decision = decided.get(one.id)?.decision;
    if (!decision) return [line(one, "No decision yet")];
    return decision.outcome === "rejected" ? [line(one, "Rejected, but still in use")] : [];
  });
  return [
    {
      title: "Waiting for an answer",
      why: "Somebody sent these for review.",
      items: rows
        .filter((row) => row.state === "in_review")
        .map((row) => ({
          key: row.id,
          name: row.system_name,
          to: `../reviews/${row.id}`,
          words: row.last_step
            ? `Sent by ${row.last_step.by}, ${day.format(new Date(row.last_step.created_at))}`
            : "",
        })),
    },
    {
      title: "Approvals to look at again",
      why: "The system has changed since, or the approval ends.",
      items: again,
    },
    {
      title: "Conditions to meet",
      why: "An approval depends on each of these.",
      items: conditions.map((one) => ({
        key: one.id,
        name: one.system_name,
        to: `../reviews/${one.review_id}`,
        words: `${one.text.replace(/\.$/, "")}. ${one.person}, ${new Date(`${one.due}T23:59`).getTime() < today ? "overdue since" : "due"} ${plainDay(one.due)}`,
      })),
    },
    { title: "In use without an approval", why: "People already work with these.", items: used },
    {
      title: "Nobody looks after these",
      why: "Without an owner, nobody can send them for review.",
      items: live.filter((one) => !one.owner).map((one) => line(one, "No owner")),
    },
  ].filter((group) => group.items.length > 0);
}

export function OverviewPage() {
  const { fail } = useSignedIn();
  const { id, name, allowed_actions } = useOrganisation();
  const logs = allowed_actions.includes("read_audit_log");
  const [found, setFound] = useState<{
    all: SystemRow[];
    rows: ReviewRow[];
    conditions: Condition[];
  }>();
  const [events, setEvents] = useState<AuditEvent[]>();
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    const problem = (reason: unknown) => setMessage(fail(reason).message);
    Promise.all([systems(id), reviews(id), openConditions(id)]).then(
      ([all, rows, conditions]) => setFound({ all, rows, conditions }),
      problem,
    );
    if (logs) auditEvents(id).then((page) => setEvents(page.events.slice(0, 6)), problem);
  }, [id, logs, fail]);

  const groups = found && attention(found.all, found.rows, found.conditions);
  return (
    <>
      <PageHeading above={name}>Overview</PageHeading>
      <div className="mt-6">
        <FormMessage>{message}</FormMessage>
      </div>
      <div className={`grid gap-14 ${logs ? "lg:grid-cols-[1.7fr_1fr] lg:gap-20" : ""}`}>
        <div className="flex min-w-0 flex-col gap-10">
          {groups?.length === 0 && (
            <p className="mt-2 max-w-[52ch] text-lg text-stone">
              {found?.all.length === 0 ? (
                <>
                  Nothing is registered yet.{" "}
                  <Link to="../systems" relative="path" className="underline underline-offset-4">
                    Go to AI systems
                  </Link>{" "}
                  to add the first one.
                </>
              ) : (
                "Nothing needs attention right now."
              )}
            </p>
          )}
          {groups?.map(({ title, why, items }) => (
            <Group key={title} title={title} why={why}>
              {items.map((item) => (
                <li
                  key={item.key}
                  className="relative grid gap-x-8 gap-y-1 border-walnut border-b py-4 hover:bg-walnut/40 sm:grid-cols-[1fr_1.4fr] sm:items-baseline"
                >
                  <Link
                    to={item.to}
                    relative="path"
                    className="min-w-0 break-words font-semibold text-lg underline underline-offset-4 after:absolute after:inset-0"
                  >
                    {item.name}
                  </Link>
                  <p className="break-words text-stone">{item.words}</p>
                </li>
              ))}
            </Group>
          ))}
          {events && <Filler name="scales" />}
        </div>
        {events && (
          <section aria-label="Latest entries" className="min-w-0">
            <h2 className="text-2xl">Latest entries</h2>
            <ol className="mt-4 border-walnut border-t">
              {events.map((event) => (
                <li key={event.id} className="border-walnut border-b py-3">
                  <p className="break-words">
                    <strong className="font-semibold">{actorName(event)}</strong> {describe(event)}
                  </p>
                  <p className="text-[15px] text-stone">
                    {moment.format(new Date(event.created_at))}
                  </p>
                </li>
              ))}
            </ol>
            <Link to="../audit-log" relative="path" className={linkButton}>
              Open the audit log
            </Link>
          </section>
        )}
      </div>
    </>
  );
}

function Group({ title, why, children }: { title: string; why: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-1 text-stone">{why}</p>
      <ul className="mt-4 border-walnut border-t">{children}</ul>
    </section>
  );
}
