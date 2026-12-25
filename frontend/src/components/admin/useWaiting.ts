import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useAdminDecideHoliday, useAdminRequestCover, useAdminWaiting, useSignInAs } from "../../hooks/useAdmin";
import { useBusinesses } from "../../hooks/useBusinesses";
import { confirmAction } from "../../lib/confirm";
import { groupHolidays } from "../../lib/holidayGroups";
import type { AdminWaiting } from "../../api/admin.api";
import type { HolidayRequest } from "../../types";

export type WaitingTab = "holidays" | "shifts" | "rotas";

export const utcDay = (iso: string, weekday = true) =>
  new Date(iso).toLocaleDateString("en-GB", { ...(weekday && { weekday: "short" }), day: "numeric", month: "short", timeZone: "UTC" });

// Everything in every business that's waiting on someone, and what the admin can do about each.
// The tab and business are in the address, so the overview's numbers can link straight to them.
export function useWaiting() {
  const [params, setParams] = useSearchParams();
  const { data, isLoading } = useAdminWaiting();
  const { data: businesses } = useBusinesses();
  const decide = useAdminDecideHoliday();
  const cover = useAdminRequestCover();
  const signInAs = useSignInAs();
  const show = params.get("show");
  const tab: WaitingTab = show === "shifts" || show === "rotas" ? show : "holidays";
  const business = params.get("business") ?? "";
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const holidays = useMemo(() => {
    const rows = (data?.holidays ?? []).filter((h) => !business || h.user.business?.id === business);
    // Days asked for together are one request
    return groupHolidays(rows as unknown as HolidayRequest[])
      .map((b) => ({ ...b, person: (b.requests[0] as unknown as AdminWaiting["holidays"][number]).user, askedAt: b.requests[0].createdAt }))
      .sort((a, b) => a.start.localeCompare(b.start));
  }, [data, business]);
  const shifts = (data?.shifts ?? []).filter((s) => !business || s.rota.business.id === business);
  const rotas = (data?.rotas ?? []).filter((r) => !business || r.business.id === business);

  const ownerOf = (businessId: string) => businesses?.find((b) => b.id === businessId)?.users.find((u) => u.active);

  return {
    isLoading,
    tab,
    setTab: (t: WaitingTab) => set("show", t),
    business,
    setBusiness: (id: string) => set("business", id),
    businesses,
    holidays,
    shifts,
    rotas,
    busy: decide.isPending || cover.isPending,
    approve: (h: (typeof holidays)[number]) => decide.mutate({ ids: h.ids, status: "APPROVED" }),
    decline: (h: (typeof holidays)[number]) =>
      confirmAction({ title: `Decline ${h.person.firstName}'s holiday?`, body: `${h.person.firstName} is told it was declined.`, confirmLabel: "Decline" }).then(
        (ok) => ok && decide.mutate({ ids: h.ids, status: "REJECTED" }),
      ),
    askCover: (s: (typeof shifts)[number]) =>
      confirmAction({
        title: "Ask staff to cover this shift?",
        body: `Everyone who can work ${s.location ? `at ${s.location}` : "it"} gets an alert: ${utcDay(s.date)}, ${s.startTime} to ${s.endTime}.`,
        confirmLabel: "Ask",
        tone: "default",
      }).then((ok) => ok && cover.mutate(s.id)),
    ownerOf,
    openAsOwner: (businessId: string) => {
      const owner = ownerOf(businessId);
      if (owner) signInAs.mutate(owner.id);
    },
  };
}
export type Waiting = ReturnType<typeof useWaiting>;
