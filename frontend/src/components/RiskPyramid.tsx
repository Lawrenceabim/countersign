type Tier = { name: string; systems: { name: string; open?: boolean }[]; look: string };

/** Sample data. The real pyramid is filled from confirmed classifications in phase 3. */
const TIERS: Tier[] = [
  {
    name: "Prohibited",
    systems: [{ name: "Emotion analysis" }],
    look: "bg-ink text-white",
  },
  {
    name: "High-risk",
    systems: [{ name: "CV screening tool", open: true }],
    look: "bg-white text-ink",
  },
  {
    name: "Must be transparent",
    systems: [{ name: "Customer chatbot", open: true }],
    look: "bg-tier-transparent text-ink",
  },
  {
    name: "No specific duties found",
    systems: [{ name: "Fraud detection" }, { name: "Claims triage" }],
    look: "bg-tier-none text-ink",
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
    <ul aria-label="Example AI systems by EU AI Act level" className="flex flex-col gap-[5px]">
      {TIERS.map((tier, index) => (
        <li
          key={tier.name}
          style={{ clipPath: slope(index, TIERS.length) }}
          className={`flex min-h-24 flex-col items-center justify-center gap-2 text-center ${tier.look}`}
        >
          <strong className="text-[15px] leading-tight">{tier.name}</strong>
          <span className="flex flex-wrap justify-center gap-1.5">
            {tier.systems.map((system) => (
              <span
                key={system.name}
                className={`rounded-full border-[1.5px] border-ink px-3 py-0.5 font-bold text-[13px] text-ink ${
                  system.open ? "bg-signal" : "bg-white"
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
