import { ALL_ROLES, ROLES, type Role } from "../api/organisations";

/** An auditor checks the work of the others, so that role replaces all others. */
export function toggle(roles: Role[], role: Role): Role[] {
  if (roles.includes(role)) return roles.filter((other) => other !== role);
  if (role === "auditor") return ["auditor"];
  return ALL_ROLES.filter(
    (other) => other === role || (roles.includes(other) && other !== "auditor"),
  );
}

export function RolePicker({
  roles,
  onChange,
}: {
  roles: Role[];
  onChange: (roles: Role[]) => void;
}) {
  return (
    <fieldset>
      <legend className="font-semibold">Roles</legend>
      <div className="mt-2 grid gap-1">
        {ALL_ROLES.map((role) => (
          <label key={role} className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
            <input
              type="checkbox"
              className="mt-1 size-5 shrink-0 accent-bone"
              checked={roles.includes(role)}
              onChange={() => onChange(toggle(roles, role))}
            />
            <span>
              {ROLES[role][0]}
              <span className="block text-[15px] text-stone">{ROLES[role][1]}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
