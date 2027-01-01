import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from "react";
import type { ApiError } from "../api/client";
import { FormMessage, linkButton, primaryButton } from "./form";
import { useSignedIn } from "./signedIn";

/** One line of a record. What nobody has written down is shown, not hidden. */
export function Fact({
  name,
  empty = "Not recorded",
  children,
}: {
  name: string;
  empty?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-x-6 gap-y-1 border-walnut border-b py-4 sm:grid-cols-[10rem_1fr]">
      <dt className="text-stone">{name}</dt>
      <dd className="whitespace-pre-line break-words">
        {children || <span className="text-copper">{empty}</span>}
      </dd>
    </div>
  );
}

/** A form in place of what it changes. It stays open, with everything typed, if saving fails. */
export function EditForm<T>({
  title,
  button = "Save",
  save,
  onSaved,
  onCancel,
  children,
}: {
  title: string;
  button?: string;
  save: () => Promise<T>;
  onSaved: (result: T) => void;
  onCancel: () => void;
  children: (error?: ApiError) => ReactNode;
}) {
  const { fail } = useSignedIn();
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [error, setError] = useState<ApiError>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await save());
    } catch (reason) {
      setError(fail(reason));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label={title} className="grid gap-6 bg-night p-5 sm:p-7">
      <div>
        <h2 ref={heading} tabIndex={-1} className="mb-2 text-3xl outline-none">
          {title}
        </h2>
        <FormMessage>{error?.message}</FormMessage>
      </div>
      {children(error)}
      <div className="flex flex-wrap items-center gap-8">
        <button type="submit" className={primaryButton} disabled={busy}>
          {busy ? "Saving…" : button}
        </button>
        <button type="button" className={linkButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
