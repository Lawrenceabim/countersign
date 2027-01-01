import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  decidedReviews,
  LEVEL,
  OUTCOME,
  type ReviewRow,
  reviewsOf,
  STATES,
  standing,
  startReview,
} from "../api/reviews";
import type { System } from "../api/systems";
import { FormMessage, linkButton } from "./form";
import { useOrganisation, useSignedIn } from "./signedIn";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });

/** The reviews of one system, on its page. */
export function SystemReviews({ system, busy }: { system: System; busy: boolean }) {
  const { fail } = useSignedIn();
  const { id } = useOrganisation();
  const navigate = useNavigate();
  const [found, setFound] = useState<{ reviews: ReviewRow[]; may_start: boolean }>();
  const [message, setMessage] = useState<string>();
  const [starting, setStarting] = useState(false);

  // Again after every change, because a retired system can't be reviewed.
  useEffect(() => {
    reviewsOf(id, system.id).then(setFound, (reason) => setMessage(fail(reason).message));
  }, [id, system, fail]);

  async function start() {
    setStarting(true);
    setMessage(undefined);
    try {
      const made = await startReview(id, system.id);
      navigate(`/organisations/${id}/reviews/${made.id}`);
    } catch (reason) {
      setMessage(fail(reason).message);
      setStarting(false);
    }
  }

  const decided = found && decidedReviews(found.reviews).get(system.id);
  const now = standing(decided?.decision ?? undefined);
  return (
    <section>
      <h2 className="text-3xl">Decision</h2>
      <FormMessage>{message}</FormMessage>
      {found && <p className={`mt-4 text-lg ${now.open ? "text-copper" : ""}`}>{now.words}</p>}
      {decided?.decision?.standing === "changed" && (
        <p className="mt-1 max-w-[46ch] text-stone">
          Version {decided.decision.version} of the description was approved. Somebody has to look
          at the new one.
        </p>
      )}
      {decided?.decision?.level && (
        <p className="mt-1 text-stone">EU AI Act: {LEVEL[decided.decision.level][0]}</p>
      )}
      {decided && (
        <Link to={`/organisations/${id}/reviews/${decided.id}/decision`} className={linkButton}>
          Open the decision record
        </Link>
      )}
      {found && found.reviews.length > 0 && (
        <ul aria-label="Reviews" className="mt-5 border-walnut border-t">
          {found.reviews.map((review) => (
            <li key={review.id} className="border-walnut border-b py-3">
              <Link to={`/organisations/${id}/reviews/${review.id}`} className={linkButton}>
                Review of {day.format(new Date(review.created_at))}
              </Link>
              <p className="text-stone">
                {review.decision ? OUTCOME[review.decision.outcome] : STATES[review.state]}
              </p>
            </li>
          ))}
        </ul>
      )}
      {found?.may_start && !busy && (
        <>
          <button type="button" className={linkButton} disabled={starting} onClick={start}>
            {starting ? "Starting…" : "Start a review"}
          </button>
          {found.reviews.length > 0 && (
            <p className="text-stone">It starts with what the last one said.</p>
          )}
        </>
      )}
    </section>
  );
}
