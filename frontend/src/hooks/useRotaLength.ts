import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as locationApi from "../api/location.api";
import { toast } from "../components/ui/Toast";
import { DEFAULT_ROTA_WEEKS, weeksLabel } from "../lib/rotaLength";
import { useAuthStore } from "../stores/authStore";
import { useLocations } from "./useLocations";

// How many weeks new rotas cover: the store's own length if it has one, else the business's.
// Set under Settings › Rotas.
export function useRotaLength() {
  const { data: locations } = useLocations();
  const fromMe = useAuthStore((s) => s.user?.business?.rotaWeeks);
  const businessWeeks = locations?.[0]?.business?.rotaWeeks ?? fromMe ?? DEFAULT_ROTA_WEEKS;
  const weeksFor = (storeId: string | null | undefined) => locations?.find((l) => l.id === storeId)?.rotaWeeks ?? businessWeeks;
  return { businessWeeks, weeksFor };
}

const failed = (err: any) => toast(err.response?.data?.error?.message || "Couldn't save the rota length", "error");

export function useSetBusinessRotaLength() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: locationApi.setBusinessRotaLength,
    onSuccess: async (business) => {
      const { user, setUser } = useAuthStore.getState();
      if (user) setUser({ ...user, business });
      toast(`New rotas will cover ${weeksLabel(business.rotaWeeks ?? DEFAULT_ROTA_WEEKS)}`, "success");
      await qc.invalidateQueries({ queryKey: ["locations"] });
    },
    onError: failed,
  });
}

export function useSetStoreRotaLength() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, rotaWeeks }: { id: string; rotaWeeks: number | null }) => locationApi.setStoreRotaLength(id, rotaWeeks),
    onSuccess: async (s) => {
      toast(s.rotaWeeks ? `New rotas at ${s.name} will cover ${weeksLabel(s.rotaWeeks)}` : `${s.name} now uses the business default`, "success");
      await qc.invalidateQueries({ queryKey: ["locations"] });
    },
    onError: failed,
  });
}
