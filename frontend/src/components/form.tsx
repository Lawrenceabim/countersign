import {
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useState,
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

/** A password, hidden until the person wants to check it. */
export function PasswordField({
  label,
  hint,
  error,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & Words) {
  const [shown, setShown] = useState(false);
  // An empty field is a new start: after a wrong password or a change, the next one is hidden.
  useEffect(() => {
    if (!input.value) setShown(false);
  }, [input.value]);
  return (
    <Labelled label={label} hint={hint} error={error}>
      {({ className, ...wiring }) => (
        <div className="relative">
          <input
            {...input}
            {...wiring}
            type={shown ? "text" : "password"}
            // While it is shown, a browser must not correct it or send it to a spelling service.
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={`${className} pr-13`}
          />
          <button
            type="button"
            aria-label={`Show: ${label}`}
            aria-pressed={shown}
            aria-controls={wiring.id}
            onClick={() => setShown(!shown)}
            className="absolute inset-y-0 right-0 grid w-12 place-items-center text-stone -outline-offset-4 hover:text-bone"
          >
            <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
              <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M2.5 12C5 7.7 8.3 5.6 12 5.6s7 2.1 9.5 6.4c-2.5 4.3-5.8 6.4-9.5 6.4S5 16.3 2.5 12Z" />
                <circle cx="12" cy="12" r="3.1" />
                {shown && <path d="M4.5 20 19.5 4" />}
              </g>
            </svg>
          </button>
        </div>
      )}
    </Labelled>
  );
}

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
