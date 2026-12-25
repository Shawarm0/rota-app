import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as roleApi from "../api/role.api";
import { useAuthStore } from "../stores/authStore";
import { useFeatures } from "./useFeatures";
import { toast } from "../components/ui/Toast";
import type { JobRole, User } from "../types";

const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback;

// Only owners and store managers can load roles; pass false for everyone else
export function useRoles(enabled = true) {
  const { has } = useFeatures();
  // System admins have no business, so no roles
  const inBusiness = useAuthStore((s) => s.user?.role !== "SYSTEM_ADMIN");
  return useQuery({ queryKey: ["roles"], queryFn: roleApi.listRoles, enabled: enabled && inBusiness && has("ROLES") });
}

// Names and colours show on people and shifts too
function useRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const key of ["roles", "users", "allShifts", "rota"]) qc.invalidateQueries({ queryKey: [key] });
  };
}

export function useCreateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: roleApi.createRole,
    onSuccess: (role) => {
      qc.setQueryData<JobRole[]>(["roles"], (old) => [...(old ?? []), role]);
      toast(`${role.name} added`, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't add the role"), "error"),
  });
}

export function useUpdateRole() {
  const qc = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { name?: string; color?: string } }) => roleApi.updateRole(id, data),
    onMutate: ({ id, data }) => qc.setQueryData<JobRole[]>(["roles"], (old) => old?.map((r) => (r.id === id ? { ...r, ...data } : r))),
    onError: (err) => toast(errorText(err, "Couldn't change the role"), "error"),
    onSettled: refresh,
  });
}

export function useDeleteRole() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (role: JobRole) => roleApi.deleteRole(role.id),
    onSuccess: (_r, role) => toast(`${role.name} deleted`, "success"),
    onError: (err) => toast(errorText(err, "Couldn't delete the role"), "error"),
    onSettled: refresh,
  });
}

// Someone's roles, shown straight away and put back if they can't be saved
export function useSetPersonRoles() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ person, main, also }: { person: User; main: string | null; also: string[] }) => roleApi.setPersonRoles(person.id, main, also),
    onMutate: async ({ person, main, also }) => {
      await qc.cancelQueries({ queryKey: ["users"] });
      const role = qc.getQueryData<JobRole[]>(["roles"])?.find((r) => r.id === main);
      qc.setQueriesData<User[] | User>({ queryKey: ["users"] }, (old) =>
        Array.isArray(old)
          ? old.map((u) =>
              u.id === person.id
                ? { ...u, categoryId: main, category: role ? { id: role.id, name: role.name, color: role.color } : null, alsoRoles: also.filter((id) => id !== main).map((categoryId) => ({ categoryId })) }
                : u,
            )
          : old,
      );
    },
    onError: (err) => toast(errorText(err, "Couldn't change their role"), "error"),
    onSettled: () => {
      for (const key of ["users", "roles", "allShifts"]) qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

// Daily numbers show at once and save a moment after the last change, so tapping + a few times is one save
const waiting = new Map<string, ReturnType<typeof setTimeout>>();
export function useSetNeeds() {
  const qc = useQueryClient();
  return (roleId: string, locationId: string, days: number[] | null) => {
    void qc.cancelQueries({ queryKey: ["roles"] });
    qc.setQueryData<JobRole[]>(["roles"], (old) =>
      old?.map((r) => (r.id === roleId ? { ...r, needs: [...(r.needs ?? []).filter((n) => n.locationId !== locationId), ...(days ? [{ locationId, days }] : [])] } : r)),
    );
    const key = `${roleId}|${locationId}`;
    clearTimeout(waiting.get(key));
    waiting.set(
      key,
      setTimeout(async () => {
        waiting.delete(key);
        try {
          await roleApi.setNeeds(roleId, locationId, days);
        } catch (err) {
          toast(errorText(err, "Couldn't save the daily numbers"), "error");
        }
        if (!waiting.size) qc.invalidateQueries({ queryKey: ["roles"] });
      }, 500),
    );
  };
}
