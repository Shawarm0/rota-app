import { useSearchParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { compactFieldClass } from "../../components/ui/styles";
import { ActivityRow } from "../../components/admin/AdminParts";
import { useActivityActions, useAdminActivity } from "../../hooks/useAdmin";
import { useBusinesses } from "../../hooks/useBusinesses";
import { useUsers } from "../../hooks/useUsers";
import { formatActivityDate } from "../../lib/activity";
import type { AdminActivityEntry } from "../../api/admin.api";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminActivity } from "../../phone/Admin";

// Plain names for the actions in the filter
export const ACTION_NAMES: Record<string, string> = {
  CREATE: "Added something",
  UPDATE: "Changed something",
  DELETE: "Deleted something",
  ADD_ADDITIONAL: "Added a shift",
  EDIT_SHIFT: "Edited a shift",
  DELETE_SHIFT: "Deleted a shift",
  REQUEST_COVER: "Asked for cover",
  APPROVE_CROSS_STORE: `Approved working at another ${term.store}`,
  REJECT_CROSS_STORE: `Declined working at another ${term.store}`,
  PUBLISH: "Published a rota",
  SIGN_IN_AS: "Admin signed in as someone",
  UPDATE_ROLE: "Admin changed a role",
  ANNOUNCE: "Admin sent an announcement",
  MESSAGE: "Admin sent a message",
  BIN: "Admin deleted something",
  RESTORE: "Admin put something back",
  PAYMENT: "Admin marked a payment",
  PAYMENT_REMOVED: "Admin removed a payment",
  CLOSE_ROTA: "Admin closed Rota",
  OPEN_ROTA: "Admin opened Rota",
  TWO_STEP_ON: "Turned on two-step sign-in",
  TWO_STEP_OFF: "Turned off two-step sign-in",
  TWO_STEP_RESET: "Turned off two-step for someone",
  PAUSE: "Admin paused a business",
  RESUME: "Admin resumed a business",
  SET_NOTES: "Admin changed notes",
  SET_PLAN: "Admin changed a plan",
  BULK: "Admin changed several people",
  EXPORT: "Admin downloaded data",
  SIGN_OUT: "Signed someone out",
  END_SESSION: "Ended a sign-in",
  CLEAN_UP: "Admin cleared old data",
};

export function AdminActivityPage() {
  return useIsDesktop() ? <AdminActivityPageDesktop /> : <PhoneAdminActivity />;
}

// Everything everyone has done, newest first, filterable by business, person and kind of action
function AdminActivityPageDesktop() {
  const [params, setParams] = useSearchParams();
  const businessId = params.get("business") ?? "";
  const userId = params.get("person") ?? "";
  const action = params.get("action") ?? "";
  const { data: businesses } = useBusinesses();
  const { data: users } = useUsers();
  const { data: actions } = useActivityActions();
  const activity = useAdminActivity({ businessId: businessId || undefined, userId: userId || undefined, action: action || undefined });

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const items = activity.data?.pages.flatMap((p) => p.items) ?? [];
  // Grouped by day, like a diary
  const days: { day: string; items: AdminActivityEntry[] }[] = [];
  for (const e of items) {
    const day = formatActivityDate(e.createdAt);
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(e);
    else days.push({ day, items: [e] });
  }
  const people = (users ?? [])
    .filter((u) => !businessId || u.businessId === businessId || u.role === "SYSTEM_ADMIN")
    .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));

  return (
    <>
      <TopBar title="Activity" subtitle="Everything anyone has done, in every business" />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:px-8 md:pt-0">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Business" value={businessId} onChange={(e) => set("business", e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
            <option value="">All businesses</option>
            {businesses?.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <select aria-label="Person" value={userId} onChange={(e) => set("person", e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
            <option value="">Everyone</option>
            {people.map((u) => (
              <option key={u.id} value={u.id}>
                {u.firstName} {u.lastName}
                {u.role === "SYSTEM_ADMIN" ? " (admin)" : ""}
              </option>
            ))}
          </select>
          <select aria-label="What happened" value={action} onChange={(e) => set("action", e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
            <option value="">Anything</option>
            {actions?.map((a) => (
              <option key={a} value={a}>{ACTION_NAMES[a] ?? a.toLowerCase().replace(/_/g, " ")}</option>
            ))}
          </select>
          {(businessId || userId || action) && (
            <Button size="sm" variant="ghost" onClick={() => setParams({}, { replace: true })}>
              Clear
            </Button>
          )}
        </div>

        {activity.isLoading ? (
          <Card padding={false}>
            <ListSkeleton rows={5} />
          </Card>
        ) : !items.length ? (
          <Card>
            <p className="text-sm text-fg-3">Nothing matches.</p>
          </Card>
        ) : (
          days.map((d) => (
            <Card key={d.day} padding={false} className="overflow-hidden">
              <p className="border-b border-line-soft bg-canvas px-4 py-2 text-[13px] font-medium text-fg-2 sm:px-5">{d.day}</p>
              <ul className="divide-y divide-line-soft">
                {d.items.map((e) => (
                  <ActivityRow key={e.id} entry={e} showBusiness={!businessId} />
                ))}
              </ul>
            </Card>
          ))
        )}
        {activity.hasNextPage && (
          <div>
            <Button variant="secondary" onClick={() => activity.fetchNextPage()} loading={activity.isFetchingNextPage}>
              Show older
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
