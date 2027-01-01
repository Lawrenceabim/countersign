import { type SubmitEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { ApiError } from "../api/client";
import { type Description, type Facts, register } from "../api/systems";
import { Parts } from "../components/Art";
import { FormMessage, linkButton, primaryButton } from "../components/form";
import { Notice } from "../components/Layout";
import { PageHeading } from "../components/PageHeading";
import { useOrganisation, useSignedIn } from "../components/signedIn";
import { DescriptionFields, FactsFields, OwnerField } from "../components/systemFields";

const EMPTY = { purpose: "", vendor: "", model: "", data_used: "", people: "", regions: "" };

export function RegisterSystemPage() {
  const { fail } = useSignedIn();
  const organisation = useOrganisation();
  const navigate = useNavigate();
  const [facts, setFacts] = useState<Facts>({ name: "", stage: "in_use", in_use_since: null });
  const [owner, setOwner] = useState("");
  const [description, setDescription] = useState<Description>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();

  if (!organisation.allowed_actions.includes("register_system"))
    return (
      <Notice title="Register an AI system">
        Your role doesn’t allow this. A contributor, a reviewer or an administrator can do it.
      </Notice>
    );

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body = { ...facts, ...description, owner_id: owner || null };
      const made = await register(organisation.id, body);
      navigate(`../${made.id}`, { relative: "path", replace: true });
    } catch (reason) {
      setError(fail(reason));
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading above={organisation.name}>Register an AI system</PageHeading>
      <p className="mt-4 max-w-[60ch] text-stone">
        Write down what you know. You can leave everything except the name and the purpose empty,
        and add it later.
      </p>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <form onSubmit={submit} className="max-w-2xl">
          <FormMessage>{error?.message}</FormMessage>
          <fieldset className="mt-4 grid gap-7">
            <legend className="mb-5 font-display text-3xl">The system</legend>
            <FactsFields value={facts} error={error} onChange={setFacts} />
            <OwnerField value={owner} onChange={setOwner} startWithMe />
          </fieldset>
          <fieldset className="mt-14 grid gap-7">
            <legend className="mb-5 font-display text-3xl">What it is and does</legend>
            <DescriptionFields value={description} error={error} onChange={setDescription} />
          </fieldset>
          <div className="mt-10 flex flex-wrap items-center gap-8">
            <button type="submit" className={primaryButton} disabled={busy}>
              {busy ? "Saving…" : "Register"}
            </button>
            <Link to=".." relative="path" className={linkButton}>
              Cancel
            </Link>
          </div>
        </form>
        <Parts />
      </div>
    </>
  );
}
