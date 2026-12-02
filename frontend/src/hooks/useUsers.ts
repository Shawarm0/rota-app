import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as userApi from "../api/user.api";
import { toast } from "../components/ui/Toast";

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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast("Employee created", "success");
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
      qc.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useEnableUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: userApi.enableUser,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast("User enabled", "success");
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

export function useResetPassword() {
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      userApi.resetPassword(id, newPassword),
    onSuccess: () => toast("Password reset", "success"),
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
