import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as userApi from "../api/user.api";
import { toast } from "../components/ui/Toast";
import { term } from "../lib/terms";

export function useUsers(role?: string, enabled = true) {
  return useQuery({
    queryKey: ["users", role],
    queryFn: () => userApi.listUsers(role),
    enabled,
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: userApi.createUser,
    onSuccess: (_user, input) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["businesses"] });
      qc.invalidateQueries({ queryKey: ["admin"] });
      toast({ SYSTEM_ADMIN: "Admin added", OWNER: "Owner added", MANAGER: `${term.Store} manager added`, EMPLOYEE: "Employee added" }[input.role], "success");
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Failed to create employee", "error"),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof userApi.updateUser>[1] }) =>
      userApi.updateUser(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast("Employee updated", "success");
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Failed to update employee", "error"),
  });
}

export function useDisableUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: userApi.disableUser,
    onSuccess: () => {
      for (const key of ["users", "allShifts", "shiftsToCover", "availableShifts", "dashboard", "rota"]) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't deactivate them", "error"),
  });
}

export function useEnableUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: userApi.enableUser,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast("They can sign in again", "success");
    },
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: userApi.deleteUser,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast("User deleted", "success");
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error?.message || "Failed to delete user";
      toast(msg, "error");
    },
  });
}

export function useSignOutEverywhere() {
  return useMutation({
    mutationFn: userApi.signOutEverywhere,
    onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't sign them out", "error"),
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      userApi.resetPassword(id, newPassword),
    onSuccess: () => toast("New password set. They're signed out everywhere until they use it.", "success"),
    onError: (err: any) => toast(err.response?.data?.error?.message || "Failed to reset password", "error"),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: ({ currentPassword, newPassword }: { currentPassword: string; newPassword: string }) =>
      userApi.changePassword(currentPassword, newPassword),
    onSuccess: () => toast("Password changed", "success"),
    onError: (err: any) => toast(err.response?.data?.error?.message || "Failed to change password", "error"),
  });
}
