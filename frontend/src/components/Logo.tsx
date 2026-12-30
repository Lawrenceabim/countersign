/** Two facing marks: the first signer's, and the countersignature that answers it. */
export function Logo() {
  return (
    <span className="flex items-center gap-3">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
        <g fill="none" strokeWidth="4.4">
          <path d="M24.4 6.8a12.4 12.4 0 1 0 0 18.4" stroke="currentColor" />
          <path d="M12.5 12a5.3 5.3 0 1 1 0 8" className="stroke-copper" />
        </g>
      </svg>
      <span className="font-display text-[1.6rem] leading-none">Countersign</span>
    </span>
  );
}
