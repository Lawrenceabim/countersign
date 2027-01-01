import { useEffect, useState } from "react";
import { Link } from "react-router";
import { type Decision, decidedReviews, reviews, standing } from "../api/reviews";
import { STAGES, type Stage, type SystemRow, systems } from "../api/systems";
import { Field, FormMessage, primaryButton, Select } from "../components/form";
import { PageHeading } from "../components/PageHeading";
import { useOrganisation, useSignedIn } from "../components/signedIn";

const matches = (row: SystemRow, words: string, stage: Stage | "") =>
  (!stage || row.stage === stage) &&
  [row.name, row.vendor, row.owner?.name ?? ""].some((text) =>
    text.toLowerCase().includes(words.trim().toLowerCase()),
  );

export function SystemsPage() {
  const { fail } = useSignedIn();
  const { id, name, allowed_actions } = useOrganisation();
  const registers = allowed_actions.includes("register_system");
  const [rows, setRows] = useState<SystemRow[]>();
  const [decisions, setDecisions] = useState<Map<string, Decision | null>>();
  const [message, setMessage] = useState<string>();
  const [words, setWords] = useState("");
  const [stage, setStage] = useState<Stage | "">("");

  useEffect(() => {
    const problem = (reason: unknown) => setMessage(fail(reason).message);
    systems(id).then(setRows, problem);
    reviews(id).then(
      (all) =>
        setDecisions(new Map([...decidedReviews(all)].map(([key, row]) => [key, row.decision]))),
      problem,
    );
  }, [id, fail]);

  const add = registers && (
    <Link to="new" className={`self-end justify-self-start ${primaryButton}`}>
      Register an AI system
    </Link>
  );
  const found = rows?.filter((row) => matches(row, words, stage)) ?? [];
  return (
    <>
      <PageHeading above={name}>AI systems</PageHeading>
      <div className="mt-6">
        <FormMessage>{message}</FormMessage>
      </div>
      {rows?.length === 0 && (
        <div className="mt-8 grid gap-7">
          <p className="max-w-[56ch] text-lg text-stone">
            Nothing is registered yet.{" "}
            {registers
              ? "Start with a system that people already use, even if nobody has approved it."
              : "A contributor, a reviewer or an administrator can register the first one."}
          </p>
          {add}
        </div>
      )}
      {rows && rows.length > 0 && (
        <>
          <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_auto]">
            <search className="grid gap-6 sm:grid-cols-[2fr_1fr]">
              <Field
                label="Search"
                type="search"
                placeholder="Name, vendor or owner"
                value={words}
                onChange={(event) => setWords(event.target.value)}
              />
              <Select
                label="Stage"
                value={stage}
                onChange={(event) => setStage(event.target.value as Stage | "")}
              >
                <option value="">All stages</option>
                {Object.entries(STAGES).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </Select>
            </search>
            {add}
          </div>
          <p role="status" className="mt-8 text-stone">
            {found.length === rows.length
              ? `${rows.length} ${rows.length === 1 ? "system" : "systems"}`
              : `${found.length} of ${rows.length} systems`}
          </p>
          <ul className="mt-3 border-walnut border-t" aria-label="AI systems">
            {found.map((row) => (
              <Row key={row.id} row={row} decisions={decisions} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Row({
  row,
  decisions,
}: {
  row: SystemRow;
  /** Undefined until they are loaded. "No decision yet" would be wrong before. */
  decisions?: Map<string, Decision | null>;
}) {
  const now = decisions && standing(decisions.get(row.id) ?? undefined);
  return (
    <li className="relative grid gap-x-8 gap-y-1 border-walnut border-b py-5 hover:bg-walnut/40 md:grid-cols-[2fr_1fr_1.4fr_1fr] md:items-baseline">
      <div className="min-w-0">
        {/* The link covers the whole row, and a screen reader hears only the name. */}
        <Link
          to={row.id}
          className="break-words font-semibold text-lg underline underline-offset-4 after:absolute after:inset-0"
        >
          {row.name}
        </Link>
        <p className="break-words text-stone">{row.vendor || "Vendor not recorded"}</p>
      </div>
      <p>{STAGES[row.stage]}</p>
      <p className={now?.open ? "text-copper" : ""}>{now?.words}</p>
      <p className={row.owner ? "break-words" : "text-copper"}>{row.owner?.name ?? "No owner"}</p>
    </li>
  );
}
