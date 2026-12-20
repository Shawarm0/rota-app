import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as holidayApi from "../api/holiday.api";
import { toast } from "../components/ui/Toast";
import { useAuthStore } from "../stores/authStore";

export function useHolidayRequests(status?: string) {
  return useQuery({
    queryKey: ["holidays", status],
    queryFn: () => holidayApi.listHolidayRequests(status),
  });
}

export function useApprovedHolidays(from?: string, to?: string, enabled = true) {
  return useQuery({
    queryKey: ["approvedHolidays", from, to],
    queryFn: () => holidayApi.getApprovedHolidays(from, to),
    enabled,
  });
}

export function useRequestHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: holidayApi.requestHoliday,
    onSuccess: (data, vars) => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
      const count = Array.isArray(data) ? data.length : 1;
      // Asked off one shift (from search's "cover"): say what happens next
      if (vars.shiftId) toast("Asked for the day off. Once your manager approves it, your shift opens for others.", "success");
      else toast(`${count} holiday request${count > 1 ? "s" : ""} submitted`, "success");
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error?.message || "Failed to request holiday";
      toast(msg, "error");
    },
  });
}

// Approving a day off for a shift they'd already clocked in for: it stays theirs
function warnWorked(worked: number) {
  toast(`${worked === 1 ? "Their shift that day" : `${worked} of their shifts`} stayed on the rota because they'd already clocked in, so ${worked === 1 ? "it wasn't" : "they weren't"} put up for cover.`, "info");
}

export function useApproveHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: holidayApi.approveHoliday,
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ["holidays", "PENDING"] });
      const prev = qc.getQueryData<any[]>(["holidays", "PENDING"]);
      if (prev) {
        qc.setQueryData(["holidays", "PENDING"], prev.filter((h: any) => h.id !== id));
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["holidays", "PENDING"], ctx.prev);
      toast("Failed to approve holiday", "error");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
      qc.invalidateQueries({ queryKey: ["approvedHolidays"] });
      qc.invalidateQueries({ queryKey: ["availableShifts"] });
      qc.invalidateQueries({ queryKey: ["shiftsToCover"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["allShifts"] });
    },
    onSuccess: (result: { workedShifts?: number } | undefined) => {
      toast("Holiday approved", "success");
      if (result?.workedShifts) warnWorked(result.workedShifts);
    },
  });
}

export function useRejectHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      holidayApi.rejectHoliday(id, reason),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: ["holidays", "PENDING"] });
      const prev = qc.getQueryData<any[]>(["holidays", "PENDING"]);
      if (prev) {
        qc.setQueryData(["holidays", "PENDING"], prev.filter((h: any) => h.id !== id));
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["holidays", "PENDING"], ctx.prev);
      toast("Failed to reject holiday", "error");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onSuccess: () => {
      toast("Holiday rejected", "success");
    },
  });
}

export function useUpdateHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { date?: string; reason?: string | null; status?: string } }) =>
      holidayApi.updateHoliday(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
      qc.invalidateQueries({ queryKey: ["approvedHolidays"] });
      qc.invalidateQueries({ queryKey: ["availableShifts"] });
      qc.invalidateQueries({ queryKey: ["shiftsToCover"] });
      qc.invalidateQueries({ queryKey: ["allShifts"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast("Holiday updated", "success");
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error?.message || "Failed to update holiday";
      toast(msg, "error");
    },
  });
}

export function useDeleteHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: holidayApi.deleteHoliday,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
      qc.invalidateQueries({ queryKey: ["approvedHolidays"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast("Holiday deleted", "success");
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error?.message || "Failed to delete holiday";
      toast(msg, "error");
    },
  });
}

export function useCancelHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: holidayApi.cancelHoliday,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
      toast("Holiday cancelled", "success");
    },
  });
}

// Approve, reject, cancel or delete every day of a booking at once, with one message at the end
export function useHolidayBookingAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, action }: { ids: string[]; action: "approve" | "reject" | "decide-approve" | "decide-reject" | "cancel" | "delete" }) => {
      // Managers set the status directly (it can change after a decision); assistant managers use approve/reject
      const run = (id: string) =>
        action === "approve"
          ? holidayApi.updateHoliday(id, { status: "APPROVED" })
          : action === "reject"
            ? holidayApi.updateHoliday(id, { status: "REJECTED" })
            : action === "decide-approve"
              ? holidayApi.approveHoliday(id)
              : action === "decide-reject"
                ? holidayApi.rejectHoliday(id)
                : action === "cancel"
                  ? holidayApi.cancelHoliday(id)
                  : holidayApi.deleteHoliday(id);
      let worked = 0;
      for (const id of ids) {
        const result = (await run(id)) as { workedShifts?: number } | undefined;
        worked += result?.workedShifts ?? 0;
      }
      return { count: ids.length, action, worked };
    },
    onSuccess: ({ count, action, worked }, { ids }) => {
      if (worked) warnWorked(worked);
      const verb = { approve: "approved", "decide-approve": "approved", reject: "declined", "decide-reject": "declined", cancel: "cancelled", delete: "deleted" }[action];
      // A decline by mistake can be put back to pending (managers can set a holiday's status)
      const role = useAuthStore.getState().user?.role;
      const canUndo = (action === "reject" || action === "decide-reject") && (role === "MANAGER" || role === "OWNER");
      toast(
        `${count > 1 ? `${count} days` : "Holiday"} ${verb}`,
        "success",
        canUndo
          ? {
              action: {
                label: "Undo",
                onClick: async () => {
                  try {
                    for (const id of ids) await holidayApi.updateHoliday(id, { status: "PENDING" });
                    toast("Back to waiting for a decision", "success");
                  } catch {
                    toast("Couldn't undo that", "error");
                  }
                  for (const key of ["holidays", "approvedHolidays", "dashboard"]) qc.invalidateQueries({ queryKey: [key] });
                },
              },
            }
          : undefined,
      );
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't update the holiday", "error"),
    onSettled: () => {
      for (const key of ["holidays", "approvedHolidays", "availableShifts", "shiftsToCover", "allShifts", "dashboard", "myShifts"]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

// Days the signed-in person has already asked off (or has off), so "Can't make it" isn't offered twice
export function useMyDaysOff(userId?: string) {
  const { data } = useHolidayRequests();
  const days = new Map<string, "PENDING" | "APPROVED">();
  for (const r of data ?? []) {
    if (r.userId === userId && (r.status === "PENDING" || r.status === "APPROVED")) days.set(r.date.slice(0, 10), r.status);
  }
  return days;
}
