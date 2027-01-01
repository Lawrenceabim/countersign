import {
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";

type Words = { label: string; hint?: string; error?: string };
type Wiring = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
  className: string;
};

/** A label above, and below it a hint or what is wrong. */
function Labelled({
  label,
  hint,
  error,
  children,
}: Words & { children: (wiring: Wiring) => ReactNode }) {
  const id = useId();
  const note = error || hint;
  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": note ? `${id}-note` : undefined,
        className:
          "scheme-dark mt-2 block min-h-12 w-full border border-stone/60 bg-night px-4 text-bone aria-invalid:border-2 aria-invalid:border-bone",
      })}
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

export const Field = ({
  label,
  hint,
  error,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & Words) => (
  <Labelled label={label} hint={hint} error={error}>
    {(wiring) => <input {...input} {...wiring} />}
  </Labelled>
);

export const TextArea = ({
  label,
  hint,
  error,
  ...input
}: TextareaHTMLAttributes<HTMLTextAreaElement> & Words) => (
  <Labelled label={label} hint={hint} error={error}>
    {({ className, ...wiring }) => (
      <textarea rows={3} {...input} {...wiring} className={`${className} py-3`} />
    )}
  </Labelled>
);

export const Select = ({
  label,
  hint,
  error,
  ...input
}: SelectHTMLAttributes<HTMLSelectElement> & Words) => (
  <Labelled label={label} hint={hint} error={error}>
    {(wiring) => <select {...input} {...wiring} />}
  </Labelled>
);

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
export const linkButton =
  "inline-flex min-h-11 items-center font-semibold underline underline-offset-4 disabled:opacity-60";
