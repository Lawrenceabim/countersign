import { useEffect, useState } from "react";
import { fetchHealth, type Health } from "../api/health";

const WORDS: Record<Health | "checking", string> = {
  checking: "Checking the service…",
  ok: "The service and its database are running.",
  unavailable: "The service can't be reached right now.",
};

/** Only an answer that says so makes it light. Copper is for everything that is open. */
const DOT: Record<Health | "checking", string> = {
  checking: "border border-stone",
  ok: "bg-bone",
  unavailable: "bg-copper",
};

export function ServiceStatus() {
  const [health, setHealth] = useState<Health | "checking">("checking");

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) setHealth(result);
    });
    return () => controller.abort();
  }, []);

  return (
    <p role="status" className="flex items-baseline gap-2.5">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[health]}`} />
      {WORDS[health]}
    </p>
  );
}
