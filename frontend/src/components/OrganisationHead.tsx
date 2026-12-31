import type { Organisation } from "../api/organisations";

export const mayReadLog = (organisation: Organisation) =>
  organisation.allowed_actions.includes("read_audit_log");

/** The top of every page inside an organisation: its name, the title and the way to the others. */
export function OrganisationHead({
  organisation,
  title,
}: {
  organisation: Organisation | null | undefined;
  title: string;
}) {
  if (organisation === null)
    return (
      <>
        <h1 className="text-[clamp(2.2rem,4vw,3.2rem)]">Not found</h1>
        <p className="mt-4 max-w-[52ch] text-stone">
          This organisation doesn’t exist, or you don’t belong to it.
        </p>
      </>
    );
  const pages = [["Members", "members"]];
  if (organisation && mayReadLog(organisation)) pages.push(["Audit log", "audit-log"]);
  return (
    <>
      <p className="text-lg text-stone">{organisation?.name}</p>
      <h1 className="mt-1 text-[clamp(2.2rem,4vw,3.2rem)]">{title}</h1>
      {organisation && pages.length > 1 && (
        <nav aria-label="Organisation" className="mt-6 flex gap-8 border-walnut border-b">
          {pages.map(([name, address]) => (
            <a
              key={address}
              href={`/organisations/${organisation.id}/${address}`}
              aria-current={name === title ? "page" : undefined}
              className="-mb-px inline-flex min-h-11 items-center border-transparent border-b-2 font-semibold text-stone hover:text-bone aria-[current]:border-bone aria-[current]:text-bone"
            >
              {name}
            </a>
          ))}
        </nav>
      )}
    </>
  );
}
