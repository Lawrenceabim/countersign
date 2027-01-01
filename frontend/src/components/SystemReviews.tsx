import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { type ReviewRow, reviewsOf, STATES, startReview } from "../api/reviews";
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

  return (
    <section>
      <h2 className="text-3xl">Reviews</h2>
      <FormMessage>{message}</FormMessage>
      {found?.reviews.length === 0 && <p className="mt-4 text-copper text-lg">Not reviewed yet</p>}
      {found && found.reviews.length > 0 && (
        <ul className="mt-5 border-walnut border-t">
          {found.reviews.map((review) => (
            <li key={review.id} className="border-walnut border-b py-3">
              <Link to={`/organisations/${id}/reviews/${review.id}`} className={linkButton}>
                Started {day.format(new Date(review.created_at))}
              </Link>
              <p className="text-stone">{STATES[review.state]}</p>
            </li>
          ))}
        </ul>
      )}
      {found?.may_start && !busy && (
        <button type="button" className={linkButton} disabled={starting} onClick={start}>
          {starting ? "Starting…" : "Start a review"}
        </button>
      )}
    </section>
  );
}
