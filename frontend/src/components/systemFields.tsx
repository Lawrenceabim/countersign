import { useEffect, useEffectEvent, useState } from "react";
import type { ApiError } from "../api/client";
import { type Member, members } from "../api/organisations";
import { ALL_PARTS, type Description, type Facts, PARTS, STAGES, type Stage } from "../api/systems";
import { Field, Select, TextArea } from "./form";
import { useOrganisation, useSignedIn } from "./signedIn";

type Props<T> = { value: T; error?: ApiError; onChange: (value: T) => void };

const LENGTH = {
  purpose: 2000,
  vendor: 200,
  model: 200,
  data_used: 1000,
  people: 1000,
  regions: 300,
};

export function FactsFields({ value, error, onChange }: Props<Facts>) {
  const used = value.stage === "in_use" || value.stage === "retired";
  return (
    <>
      <Field
        label="Name"
        required
        maxLength={120}
        value={value.name}
        error={error?.fields.name}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
      />
      <Select
        label="Stage"
        hint="Where it is today, whether or not somebody has approved it."
        value={value.stage}
        error={error?.fields.stage}
        onChange={(event) => {
          const stage = event.target.value as Stage;
          const keeps = stage === "in_use" || stage === "retired";
          onChange({ ...value, stage, in_use_since: keeps ? value.in_use_since : null });
        }}
      >
        {Object.entries(STAGES).map(([stage, name]) => (
          <option key={stage} value={stage}>
            {name}
          </option>
        ))}
      </Select>
      {used && (
        <Field
          label="In use since"
          type="date"
          hint="Leave it empty if nobody knows."
          value={value.in_use_since ?? ""}
          error={error?.fields.in_use_since}
          onChange={(event) => onChange({ ...value, in_use_since: event.target.value || null })}
        />
      )}
    </>
  );
}

export function DescriptionFields({ value, error, onChange }: Props<Description>) {
  return ALL_PARTS.map((part) => {
    const [label, hint] = PARTS[part];
    const Input = LENGTH[part] > 300 ? TextArea : Field;
    return (
      <Input
        key={part}
        label={label}
        hint={hint}
        required={part === "purpose"}
        maxLength={LENGTH[part]}
        value={value[part]}
        error={error?.fields[part]}
        onChange={(event: { target: { value: string } }) =>
          onChange({ ...value, [part]: event.target.value })
        }
      />
    );
  });
}

/** Only a contributor can look after a system, so nobody else is in the list. */
export function OwnerField({
  value,
  onChange,
  startWithMe = false,
}: {
  value: string;
  onChange: (id: string) => void;
  /** Suggests the person who fills in the form, if they can be the owner. */
  startWithMe?: boolean;
}) {
  const { id } = useOrganisation();
  const { fail } = useSignedIn();
  const [people, setPeople] = useState<Member[]>();
  const [problem, setProblem] = useState<string>();
  const suggest = useEffectEvent((able: Member[]) => {
    const me = able.find((one) => one.is_you);
    if (startWithMe && me) onChange(me.id);
  });
  useEffect(() => {
    members(id).then(
      (all) => {
        const able = all.filter((one) => one.roles.includes("contributor"));
        setPeople(able);
        suggest(able);
      },
      (reason) => setProblem(fail(reason).message),
    );
  }, [id, fail]);
  return (
    <Select
      label="Owner"
      hint={
        people?.length === 0
          ? "Nobody here is a contributor yet. An administrator can invite one on the members page."
          : "The contributor who looks after it and keeps its description up to date."
      }
      error={problem}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">No owner yet</option>
      {people?.map((one) => (
        <option key={one.id} value={one.id}>
          {one.name}
          {one.is_you && " (you)"}
        </option>
      ))}
    </Select>
  );
}
