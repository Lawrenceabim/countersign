import { useEffect } from "react";
import { Door } from "../components/SessionGate";

export function NotFoundPage() {
  useEffect(() => {
    document.title = "Not found · Countersign";
  }, []);
  return (
    <Door>
      <h1 className="text-[clamp(2.4rem,4vw,3.4rem)]">There is nothing here</h1>
      <p className="mt-4 text-stone">
        The address may have a typing mistake. Go to{" "}
        <a href="/organisations" className="text-bone underline underline-offset-4">
          your organisations
        </a>{" "}
        or the{" "}
        <a href="/" className="text-bone underline underline-offset-4">
          start page
        </a>
        .
      </p>
    </Door>
  );
}
