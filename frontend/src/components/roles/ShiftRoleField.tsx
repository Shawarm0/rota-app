import { Select } from "../ui/Select";
import type { JobRole, User } from "../../types";

// A shift's role: the person's own unless another is picked. Not shown to businesses without roles.
export function ShiftRoleField({ id, roles, value, person, onChange }: { id: string; roles?: JobRole[]; value: string; person?: User; onChange: (id: string) => void }) {
  if (!roles?.length) return null;
  const own = roles.find((r) => r.id === person?.categoryId);
  return (
    <Select
      id={id}
      label="Role (optional)"
      value={roles.some((r) => r.id === value) ? value : ""}
      onChange={(e) => onChange(e.target.value)}
      options={[{ value: "", label: own ? `${own.name}, ${person!.firstName}'s role` : "No role" }, ...roles.filter((r) => r.id !== own?.id).map((r) => ({ value: r.id, label: r.name }))]}
    />
  );
}
