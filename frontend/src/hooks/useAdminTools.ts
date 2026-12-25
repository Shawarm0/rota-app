import { useMutation, useQuery } from "@tanstack/react-query";
import * as adminApi from "../api/admin.api";
import { toast } from "../components/ui/Toast";
import { pounds } from "../lib/money";
import { errorText, useRefresh } from "./useAdmin";

// Plans and payments, the bin, banners and search for the system admin

// Something the admin does: everything on screen catches up, and a line says it worked (or why it didn't)
function useDo<In, Out>(mutationFn: (input: In) => Promise<Out>, said: string | ((input: In, out: Out) => string), failed: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn,
    onSuccess: (out, input) => {
      refresh();
      toast(typeof said === "string" ? said : said(input, out), "success");
    },
    onError: (err) => toast(errorText(err, failed), "error"),
  });
}

export const useAdminPlans = () => useQuery({ queryKey: ["admin", "plans"], queryFn: adminApi.getPlans });
export const useSavePlan = () => useDo(adminApi.savePlan, (p) => (p.id ? `${p.name} saved` : `${p.name} added`), "Couldn't save the plan");
export const useDeletePlan = () => useDo(adminApi.deletePlan, "Plan deleted", "Couldn't delete the plan");
export const useSetBusinessPlan = () => useDo(adminApi.setBusinessPlan, "Plan saved", "Couldn't change their plan");
export const useAddPayment = () => useDo(adminApi.addPayment, (p) => `${pounds(p.amountPence)} marked as paid`, "Couldn't save the payment");
export const useDeletePayment = () => useDo(adminApi.deletePayment, "Payment removed", "Couldn't remove the payment");

export const useAdminBin = () => useQuery({ queryKey: ["admin", "bin"], queryFn: adminApi.getBin });
export const useRestore = () =>
  useDo(adminApi.restore, (_, r) => (r.shifts ? `${r.name} is back, with ${r.shifts} ${r.shifts === 1 ? "shift" : "shifts"}` : r.people ? `${r.name} is back, with ${r.people} ${r.people === 1 ? "person" : "people"}` : `${r.name} is back`), "Couldn't put it back");
export const useDeleteForGood = () => useDo(adminApi.deleteForGood, "Deleted for good", "Couldn't delete it");

export const useAdminStatus = () => useQuery({ queryKey: ["admin", "status"], queryFn: adminApi.getStatus });
export const useSaveBanner = () => useDo(adminApi.saveBanner, "Banner saved", "Couldn't save the banner");
export const useDeleteBanner = () => useDo(adminApi.deleteBanner, "Banner removed", "Couldn't remove the banner");
export const useSetClosure = () => useDo(adminApi.setClosure, (c) => (!c ? "Rota is open" : c.startsAt ? "Saved: Rota will close then" : "Rota is closed to everyone but admins"), "Couldn't change that");

export const useTurnOffTwoStepFor = () => useDo(adminApi.turnOffTwoStepFor, "Two-step sign-in is off for them", "Couldn't turn it off");

export const useAdminSearch = (q: string) => useQuery({ queryKey: ["admin", "search", q], queryFn: () => adminApi.searchAll(q), enabled: q.length > 1, placeholderData: (prev) => (q.length > 1 ? prev : undefined) });
