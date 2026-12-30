/** Sample data that shows what a decision record will hold. */
const BASIS = [
  ["Model", "Version 4.2, by the vendor"],
  ["Data", "Applications sent to the Berlin office"],
  ["Safeguard", "A recruiter reads every rejection"],
  ["Evidence", "Bias test report, version 3"],
] as const;

export function DecisionRecord() {
  return (
    <figure className="bg-bone text-ink shadow-[0_40px_80px_-30px_rgb(0_0_0/0.9)]">
      <div className="p-6 sm:p-10">
        <p className="text-[15px]">Decision record, sample</p>
        <p className="mt-1 font-display text-3xl leading-tight">CV screening tool</p>
        <p className="mt-5 text-lg leading-snug">
          Approved for first-round sorting in Berlin, until 30 June 2027, on one condition: no
          application is rejected without a person reading it.
        </p>
        <dl className="mt-7 border-ink/25 border-t">
          {BASIS.map(([name, value]) => (
            <div
              key={name}
              className="grid grid-cols-[6.5rem_1fr] gap-x-4 border-ink/25 border-b py-2.5"
            >
              <dt className="font-semibold">{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {[
            ["Requested for", "Mara Lindqvist", "the People team"],
            ["Countersigned for", "Tobias Renner", "Risk and Compliance"],
          ].map(([role, name, team]) => (
            <div key={role}>
              <p className="font-display text-2xl">{name}</p>
              <p className="mt-1.5 border-ink border-t pt-1.5 text-[15px]">
                {role} {team}
              </p>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
