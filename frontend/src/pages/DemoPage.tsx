import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { openDemo } from "../api/account";
import { asApiError } from "../api/client";
import { FormMessage, linkButton, primaryButton } from "../components/form";
import { Door } from "../components/SessionGate";

/** One button and no automatic start, so that following a link never signs anybody in. */
export function DemoPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  useEffect(() => {
    document.title = "Demo · Countersign";
  }, []);

  async function open() {
    setBusy(true);
    setMessage(undefined);
    try {
      await openDemo();
      navigate("/organisations");
    } catch (reason) {
      const problem = asApiError(reason);
      setMessage(problem.status === 404 ? "There is no demo here." : problem.message);
      setBusy(false);
    }
  }

  return (
    <Door>
      <h1 className="text-[clamp(2.4rem,4vw,3.4rem)]">Look around</h1>
      <p className="mt-4 text-stone">
        An invented insurance company uses six AI systems. One approval is overdue, one has to be
        looked at again, and one system was rejected, because the law bans it.
      </p>
      <p className="mt-4 text-stone">
        You see it as an auditor does: you can open everything and change nothing. You need no
        account.
      </p>
      <div className="mt-8">
        <FormMessage>{message}</FormMessage>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3">
        <button type="button" className={primaryButton} disabled={busy} onClick={open}>
          {busy ? "Opening…" : "Open the demo"}
        </button>
        <a href="/organisations" className={linkButton}>
          Sign in instead
        </a>
      </div>
    </Door>
  );
}
