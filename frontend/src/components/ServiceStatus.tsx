import { useEffect, useState } from "react";
import { fetchHealth, type Health } from "../api/health";

const WORDS: Record<Health | "checking", string> = {
  checking: "Checking the service…",
  ok: "The service and its database are running.",
  unavailable: "The service can't be reached right now.",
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

  return <p role="status">{WORDS[health]}</p>;
}
