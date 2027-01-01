import { useEffect, useState } from "react";
import { Link } from "react-router";
import { type ReviewRow, type ReviewState, reviews, STATES, standing } from "../api/reviews";
import { FormMessage } from "../components/form";
import { PageHeading } from "../components/PageHeading";
import { useOrganisation, useSignedIn } from "../components/signedIn";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });

const GROUPS: { title: string; states: ReviewState[] }[] = [
  { title: "Waiting for an answer", states: ["in_review"] },
  { title: "Being written", states: ["changes_requested", "draft"] },
  { title: "Decided", states: ["decided"] },
  { title: "Withdrawn", states: ["withdrawn"] },
];

const DONE = {
  submitted: "Sent",
  returned: "Sent back",
  withdrawn: "Withdrawn",
  decided: "Decided",
} as const;

function lastMove({ last_step, started_by, created_at }: ReviewRow): string {
  const [what, who, when] = last_step
    ? [DONE[last_step.kind], last_step.by, last_step.created_at]
    : ["Started", started_by, created_at];
  return `${what} by ${who}, ${day.format(new Date(when))}`;
}

export function ReviewsPage() {
  const { fail } = useSignedIn();
  const { id, name } = useOrganisation();
  const [rows, setRows] = useState<ReviewRow[]>();
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    reviews(id).then(setRows, (reason) => setMessage(fail(reason).message));
  }, [id, fail]);

  return (
    <>
      <PageHeading above={name}>Reviews</PageHeading>
      <div className="mt-6">
        <FormMessage>{message}</FormMessage>
      </div>
      {rows?.length === 0 && (
        <p className="mt-2 max-w-[56ch] text-lg text-stone">
          Nothing is under review yet. Open an AI system to start one. Its owner or a reviewer can
          do that.
        </p>
      )}
      <div className="grid gap-12">
        {GROUPS.map(({ title, states }) => {
          const group = rows?.filter((row) => states.includes(row.state)) ?? [];
          if (group.length === 0) return null;
          return (
            <section key={title} aria-label={title}>
              <h2 className="text-2xl">{title}</h2>
              <ul className="mt-4 border-walnut border-t">
                {group.map((row) => (
                  <li
                    key={row.id}
                    className="relative grid gap-x-8 gap-y-1 border-walnut border-b py-5 hover:bg-walnut/40 md:grid-cols-[2fr_1fr_1.4fr] md:items-baseline"
                  >
                    <Link
                      to={row.id}
                      className="min-w-0 break-words font-semibold text-lg underline underline-offset-4 after:absolute after:inset-0"
                    >
                      {row.system_name}
                    </Link>
                    <p>{row.decision ? standing(row.decision).words : STATES[row.state]}</p>
                    <p className="break-words text-stone">{lastMove(row)}</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
