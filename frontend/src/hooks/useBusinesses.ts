import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as businessApi from "../api/business.api";
import { toast } from "../components/ui/Toast";

export function useBusinesses() {
  return useQuery({
    queryKey: ["businesses"],
    queryFn: businessApi.listBusinesses,
  });
}

export function useCreateBusiness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: businessApi.createBusiness,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["businesses"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      toast("Business created", "success");
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error?.message || "Failed to create business";
      toast(msg, "error");
    },
  });
}

export function useRenameBusiness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ businessId, name }: { businessId: string; name: string }) => businessApi.renameBusiness(businessId, name),
    onSuccess: (b) => {
      qc.invalidateQueries({ queryKey: ["businesses"] });
      toast(`Renamed to ${b.name}`, "success");
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't rename the business", "error"),
  });
}

export function useDeleteBusiness() {
  const qc = useQueryClient();
  return useMutation({
    // Fail straight away when offline. By default it would wait, then delete the business once back online.
    networkMode: "always",
    mutationFn: ({ businessId, name }: { businessId: string; name: string }) => businessApi.deleteBusiness(businessId, name),
    onSuccess: ({ name }) => {
      qc.invalidateQueries({ queryKey: ["businesses"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      toast(`${name} deleted`, "success");
    },
    onError: (err: any) => {
      // Already deleted elsewhere, so the list is out of date
      if (err.response?.status === 404) {
        qc.invalidateQueries({ queryKey: ["businesses"] });
        qc.invalidateQueries({ queryKey: ["users"] });
      }
      const fallback = err.response ? "Failed to delete business" : "Couldn't reach the server. Check your connection and try again.";
      toast(err.response?.data?.error?.message || fallback, "error");
    },
  });
}

export function useBusinessActivity(businessId: string | null) {
  return useQuery({
    queryKey: ["business-activity", businessId],
    queryFn: () => businessApi.listActivity(businessId!),
    enabled: !!businessId,
    staleTime: 0,
  });
}

export function useDeleteBusinessActivity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ businessId, ids }: { businessId: string; ids?: string[] }) => businessApi.deleteActivity(businessId, ids),
    onSuccess: ({ deleted }) => {
      qc.invalidateQueries({ queryKey: ["business-activity"] });
      toast(`Deleted ${deleted} ${deleted === 1 ? "entry" : "entries"}`, "success");
    },
    onError: (err: any) => {
      toast(err.response?.data?.error?.message || "Failed to delete activity", "error");
    },
  });
}
