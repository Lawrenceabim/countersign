type Tier = { name: string; systems: { name: string; open?: boolean }[]; look: string };

/** Sample data. The real pyramid is filled from confirmed classifications in phase 3. */
const TIERS: Tier[] = [
  { name: "Prohibited", systems: [{ name: "Reading staff emotions" }], look: "bg-bone text-ink" },
  {
    name: "High-risk",
    systems: [{ name: "CV screening tool", open: true }],
    look: "bg-stone text-ink",
  },
  {
    name: "Must be transparent",
    systems: [{ name: "Customer chatbot", open: true }],
    look: "bg-[#6b594c] text-bone",
  },
  {
    name: "No specific duties found",
    systems: [{ name: "Fraud detection" }, { name: "Claims triage" }],
    look: "bg-walnut text-bone",
  },
];

const TOP_WIDTH = 27;

/** The sloped sides: each step continues the line of the one above it. */
export function slope(index: number, count: number): string {
  const inset = (step: number) => (100 - (TOP_WIDTH + ((100 - TOP_WIDTH) / count) * step)) / 2;
  const [top, bottom] = [inset(index), inset(index + 1)];
  return `polygon(${top}% 0, ${100 - top}% 0, ${100 - bottom}% 100%, ${bottom}% 100%)`;
}

export function RiskPyramid() {
  return (
    <ul aria-label="Example AI systems by EU AI Act level" className="flex flex-col gap-1">
      {TIERS.map((tier, index) => (
        <li
          key={tier.name}
          style={{ clipPath: slope(index, TIERS.length) }}
          className={`flex min-h-27 flex-col items-center justify-center gap-2 text-center ${tier.look}`}
        >
          <strong className="font-semibold text-[15px] leading-tight">{tier.name}</strong>
          <span className="flex flex-wrap justify-center gap-1.5">
            {tier.systems.map((system) => (
              <span
                key={system.name}
                className={`rounded-sm px-2.5 py-0.5 font-medium text-[13px] ${
                  system.open ? "bg-copper text-ink" : "bg-night text-bone"
                }`}
              >
                {system.name}
                {system.open && <span className="sr-only"> (something is open)</span>}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
