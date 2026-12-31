import { type InputHTMLAttributes, type ReactNode, useId } from "react";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
};

export function Field({ label, hint, error, ...input }: FieldProps) {
  const id = useId();
  const note = error || hint;
  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className="mt-2 block min-h-12 w-full border border-stone/60 bg-night px-4 text-bone aria-invalid:border-2 aria-invalid:border-bone"
      />
      {note && (
        <p
          id={`${id}-note`}
          className={`mt-2 text-[15px] ${error ? "font-semibold" : "text-stone"}`}
        >
          {note}
        </p>
      )}
    </div>
  );
}

/** Always present, because screen readers only announce changes inside an element they know. */
export function FormMessage({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="not-empty:border-bone not-empty:border-l-2 not-empty:pl-4">
      {children}
    </div>
  );
}

export const primaryButton =
  "inline-flex min-h-12 items-center justify-center bg-bone px-6 font-semibold text-ink transition-colors hover:bg-white disabled:opacity-60";
export const quietButton =
  "inline-flex min-h-12 items-center justify-center border border-stone/60 px-6 font-semibold transition-colors hover:border-bone disabled:opacity-60";
