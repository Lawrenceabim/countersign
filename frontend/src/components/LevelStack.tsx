import { type Classification, LEVEL, type Level } from "../api/reviews";

const LEVELS = Object.keys(LEVEL) as Level[]; // the strictest first
const [WIDTH, HEIGHT, THICK, STEP, LIFT] = [240, 264, 18, 36, 16];
const CENTRE = WIDTH / 2;

type Stone = readonly [top: string, left: string, right: string];
type Look = { plain: Stone; suggested: Stone; confirmed: Stone; edge: string };
const NIGHT: Look = {
  plain: ["#4a382d", "#35271f", "#241a14"],
  // Copper means "this is open" everywhere, and a suggestion is open.
  suggested: ["#eba877", "#c27a49", "#935834"],
  confirmed: ["#fff8ee", "#d3c9bc", "#a69b8e"],
  edge: "#0d0a08",
};
const PAPER: Look = {
  plain: ["#fbf8f3", "#ddd3c7", "#c2b6a8"],
  suggested: ["#4d3c31", "#17110d", "#30241d"],
  confirmed: ["#4d3c31", "#17110d", "#30241d"],
  edge: "#8c7f72",
};

/** A slab of stone, seen from a corner. `y` is the middle of its upper side. */
function Slab({ half, y, stone, edge }: { half: number; y: number; stone: Stone; edge: string }) {
  const deep = half * 0.42;
  const [west, east] = [CENTRE - half, CENTRE + half];
  const faces = [
    `${west},${y} ${CENTRE},${y - deep} ${east},${y} ${CENTRE},${y + deep}`,
    `${west},${y} ${CENTRE},${y + deep} ${CENTRE},${y + deep + THICK} ${west},${y + THICK}`,
    `${east},${y} ${CENTRE},${y + deep} ${CENTRE},${y + deep + THICK} ${east},${y + THICK}`,
  ];
  return faces.map((points, face) => (
    <polygon key={points} points={points} fill={stone[face]} stroke={edge} strokeLinejoin="round" />
  ));
}

/**
 * The levels of the EU AI Act as a stack of stones, with the strictest on top. The stack opens at
 * the level of this system. Nothing opens while the level isn't clear.
 */
export function LevelStack({
  level,
  confirmed,
  paper = false,
}: {
  level: Classification["level"];
  confirmed: boolean;
  /** For the decision record, which is light and gets printed. */
  paper?: boolean;
}) {
  const look = paper ? PAPER : NIGHT;
  const here = LEVELS.indexOf(level as Level);
  const stones = LEVELS.map((name, index) => {
    // The stone of this system rises a little, and the ones above it twice as much.
    const lift = here < 0 || index > here ? 0 : index === here ? LIFT : LIFT * 2;
    return { name, index, lift, half: 38 + index * 19, y: 52 + index * STEP };
  });
  return (
    <div className="flex items-stretch gap-4 sm:gap-7">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-36 shrink-0 sm:w-60"
        aria-hidden="true"
        focusable="false"
      >
        {stones.toReversed().map(({ name, index, lift, half, y }) => (
          <g
            key={name}
            className={paper ? undefined : "stone-rises"}
            style={{ transform: `translateY(${-lift}px)` }}
          >
            <Slab half={half} y={y} stone={look.plain} edge={look.edge} />
            {index === here && (
              <g className={paper ? undefined : "stone-lights"}>
                <Slab
                  half={half}
                  y={y}
                  stone={confirmed ? look.confirmed : look.suggested}
                  edge={look.edge}
                />
              </g>
            )}
          </g>
        ))}
      </svg>
      <ol
        aria-label="Levels of the EU AI Act, the strictest first"
        className="relative min-w-0 flex-1 text-[15px] leading-tight"
      >
        {stones.map(({ name, index, lift, y }) => (
          <li
            key={name}
            aria-current={index === here || undefined}
            style={{ top: `${((y - lift + THICK / 2) / HEIGHT) * 100}%` }}
            className={`absolute inset-x-0 -translate-y-1/2 ${
              index !== here
                ? paper
                  ? ""
                  : "text-stone"
                : `border-l-4 pl-3 font-semibold ${
                    paper ? "border-ink" : confirmed ? "border-bone" : "border-copper"
                  }`
            }`}
          >
            {LEVEL[name][0]}
            {index === here && <span className="sr-only">: this system</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
