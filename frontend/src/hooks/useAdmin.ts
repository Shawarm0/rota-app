import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as adminApi from "../api/admin.api";
import { toast } from "../components/ui/Toast";
import { openSignInAs } from "../lib/openSignInAs";
import { term } from "../lib/terms";

const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback;

// After any admin change, everything admin-wide and the people/business lists are refreshed
function useRefresh() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["users"] });
    qc.invalidateQueries({ queryKey: ["businesses"] });
  };
}

export function useAdminOverview() {
  return useQuery({ queryKey: ["admin", "overview"], queryFn: adminApi.getOverview, refetchInterval: 60_000 });
}

export function useAdminStats(weeks: number, businessId?: string) {
  return useQuery({
    queryKey: ["admin", "stats", weeks, businessId ?? ""],
    queryFn: () => adminApi.getStats(weeks, businessId),
    // The old charts stay up while others load
    placeholderData: keepPreviousData,
  });
}

export function useAdminWaiting() {
  return useQuery({ queryKey: ["admin", "waiting"], queryFn: adminApi.getWaiting, refetchInterval: 60_000 });
}

export function useAdminLastUsed() {
  return useQuery({ queryKey: ["admin", "last-used"], queryFn: adminApi.getLastUsed });
}

export function useAnnouncementReads() {
  return useQuery({ queryKey: ["admin", "announcement-reads"], queryFn: adminApi.getAnnouncementReads });
}

export function useAdminDecideHoliday() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: adminApi.decideHoliday,
    onSuccess: ({ workedShifts }, { status }) => {
      refresh();
      const said = status === "APPROVED" ? "Holiday approved" : "Holiday declined";
      toast(workedShifts ? `${said}. ${workedShifts} ${workedShifts === 1 ? "shift" : "shifts"} opened for others.` : said, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't save that"), "error"),
  });
}

export function useAdminRequestCover() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: adminApi.requestCover,
    onSuccess: ({ notified }) => {
      refresh();
      toast(`Asked ${notified} ${notified === 1 ? "person" : "people"} to cover it`, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't ask for cover"), "error"),
  });
}

export function useSetPaused() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, paused }: { id: string; paused: boolean }) => adminApi.setPaused(id, paused),
    onSuccess: (b) => {
      refresh();
      toast(b.pausedAt ? `${b.name} is paused` : `${b.name} is back on`, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't change that"), "error"),
  });
}

export function useSetNotes() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) => adminApi.setNotes(id, notes),
    onSuccess: () => {
      refresh();
      toast("Notes saved", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't save the notes"), "error"),
  });
}

const BULK_DONE: Record<adminApi.BulkAction, string> = { deactivate: "deactivated", reactivate: "reactivated", "sign-out": "signed out" };

export function useBulkPeople() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ ids, action }: { ids: string[]; action: adminApi.BulkAction }) => adminApi.bulkPeople(ids, action),
    onSuccess: ({ count }, { action }) => {
      refresh();
      toast(count ? `${count} ${count === 1 ? "person" : "people"} ${BULK_DONE[action]}` : "There was no one to change", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't change them"), "error"),
  });
}

export function useAdminActivity(filters: { businessId?: string; userId?: string; action?: string }) {
  return useInfiniteQuery({
    queryKey: ["admin", "activity", filters],
    queryFn: ({ pageParam }) => adminApi.getActivity({ ...filters, before: pageParam || undefined, limit: 50 }),
    initialPageParam: "",
    getNextPageParam: (last) => (last.more ? last.items[last.items.length - 1]?.createdAt : undefined),
  });
}

export function useActivityActions() {
  return useQuery({ queryKey: ["admin", "activity-actions"], queryFn: adminApi.getActivityActions, staleTime: 300_000 });
}

export function useAdminBusiness(id: string | undefined) {
  return useQuery({ queryKey: ["admin", "business", id], queryFn: () => adminApi.getBusiness(id!), enabled: !!id });
}

export function useAdminPerson(id: string | undefined) {
  return useQuery({ queryKey: ["admin", "person", id], queryFn: () => adminApi.getPerson(id!), enabled: !!id });
}

export function useAdminSystem() {
  return useQuery({ queryKey: ["admin", "system"], queryFn: adminApi.getSystem, refetchInterval: 30_000 });
}

export function useCreateStore() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ businessId, name }: { businessId: string; name: string }) => adminApi.createStore(businessId, name),
    onSuccess: (s) => {
      refresh();
      toast(`Added ${s.name}`, "success");
    },
    onError: (err) => toast(errorText(err, `Couldn't add the ${term.store}`), "error"),
  });
}

export function useRenameStore() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => adminApi.renameStore(id, name),
    onSuccess: (s) => {
      refresh();
      toast(`Renamed to ${s.name}`, "success");
    },
    onError: (err) => toast(errorText(err, `Couldn't rename the ${term.store}`), "error"),
  });
}

export function useDeleteStore() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: adminApi.deleteStore,
    onSuccess: () => {
      refresh();
      toast(`${term.Store} deleted`, "success");
    },
    onError: (err) => toast(errorText(err, `Couldn't delete the ${term.store}. Move its people and templates first.`), "error"),
  });
}

export function useSignOutBusiness() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: adminApi.signOutBusiness,
    onSuccess: ({ sessions }) => {
      refresh();
      toast(sessions ? `Ended ${sessions} ${sessions === 1 ? "sign-in" : "sign-ins"}` : "No one was signed in", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't sign them out"), "error"),
  });
}

export function useSetRole() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; role: "OWNER" | "MANAGER" | "EMPLOYEE"; locationId?: string | null; isAssistantManager?: boolean }) =>
      adminApi.setRole(id, input),
    onSuccess: (p) => {
      refresh();
      toast(`Updated ${p.firstName} ${p.lastName}`, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't change their role"), "error"),
  });
}

export function useEndSession() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: adminApi.endSession,
    onSuccess: () => {
      refresh();
      toast("Signed out on that device", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't end that sign-in"), "error"),
  });
}

export function useSignInAs() {
  return useMutation({
    mutationFn: openSignInAs,
    onError: (err) => toast(errorText(err, "Couldn't sign in as them"), "error"),
  });
}

export function useAudienceSize(audience: adminApi.Audience) {
  return useQuery({ queryKey: ["admin", "audience", audience], queryFn: () => adminApi.audienceSize(audience) });
}

export function useAnnounce() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: adminApi.announce,
    onSuccess: ({ count }) => {
      refresh();
      toast(`Sent to ${count} ${count === 1 ? "person" : "people"}`, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't send it"), "error"),
  });
}

export function useCleanUp() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: adminApi.cleanUp,
    onSuccess: ({ removed }) => {
      refresh();
      toast(removed ? `Removed ${removed}` : "Nothing to clear", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't clear them"), "error"),
  });
}

export function useExportBusiness() {
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => adminApi.exportBusiness(id, name),
    onError: (err) => toast(errorText(err, "Couldn't download the data"), "error"),
  });
}
