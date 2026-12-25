import { confirmAction } from "../../lib/confirm";
import type { JobRole } from "../../types";

export function confirmDeleteRole(role: JobRole) {
  const n = role._count?.users ?? 0;
  return confirmAction({
    title: `Delete ${role.name}?`,
    body: `${n ? `${n} ${n === 1 ? "person goes" : "people go"} back to having no role, and their shifts lose its colour.` : "No one has it as their main role."}${role.needs?.length ? " Its daily numbers go too." : ""}`,
    confirmLabel: "Delete role",
  });
}
