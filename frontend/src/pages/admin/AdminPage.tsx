import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { Badge } from "../../components/ui/Badge";
import { Menu } from "../../components/ui/Menu";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { OwnerFields, type OwnerForm } from "../../components/admin/AdminDialogs";
import { usePersonActions } from "../../components/admin/usePersonActions";
import { footerClass, whenText } from "../../lib/adminFormat";
import { WeekChart } from "../../components/admin/WeekChart";
import { ActivityList, StatGrid, StatTile } from "../../components/admin/AdminParts";
import { useUsers, useCreateUser } from "../../hooks/useUsers";
import { useBusinesses } from "../../hooks/useBusinesses";
import { useNotifications, useMarkRead } from "../../hooks/useNotifications";
import { useAdminOverview } from "../../hooks/useAdmin";
import { useAuthStore } from "../../stores/authStore";
import { ChevronRight, KeyRound, ShieldCheck, TriangleAlert, UserPlus, History } from "lucide-react";
import type { User } from "../../types";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminOverview } from "../../phone/Admin";

// The system admin's home: how everything is doing, who needs help, and the admin accounts
export function AdminPage() {
  const isDesktop = useIsDesktop();
  const me = useAuthStore((s) => s.user?.id);
  const { data: overview } = useAdminOverview();
  const { data: users, isLoading: usersLoading } = useUsers();
  const { data: businesses } = useBusinesses();
  const { data: inbox } = useNotifications(1);
  const markRead = useMarkRead();
  const createUser = useCreateUser();
  const actions = usePersonActions();
  const [showNewAdmin, setShowNewAdmin] = useState(false);
  const adminForm = useForm<OwnerForm>();
  const [params, setParams] = useSearchParams();

  const businessName = (id: string | null) => businesses?.find((b) => b.id === id)?.name ?? "—";
  const admins = (users ?? []).filter((u) => u.role === "SYSTEM_ADMIN");

  // Owners who can't sign in ask the system admin for a new password; one row per person, newest first
  const requests = useMemo(() => {
    const byPerson = new Map<string, { person: User; ids: string[]; at: string }>();
    for (const n of inbox?.notifications ?? []) {
      const id = n.data?.requestUserId;
      if (n.read || n.data?.type !== "PASSWORD_RESET_REQUEST" || typeof id !== "string") continue;
      const person = users?.find((u) => u.id === id);
      if (!person) continue;
      const row = byPerson.get(id);
      if (row) row.ids.push(n.id);
      else byPerson.set(id, { person, ids: [n.id], at: n.createdAt });
    }
    return [...byPerson.values()];
  }, [inbox, users]);
  const settle = (id: string) => requests.find((r) => r.person.id === id)?.ids.forEach((n) => markRead.mutate(n));

  // A password request link (/manager/employees?reset=<id>) opens their new password straight away
  useEffect(() => {
    const id = params.get("reset");
    if (!id || !users) return;
    const person = users.find((u) => u.id === id);
    if (person) actions.resetPassword(person, (p) => settle(p.id));
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, users]);

  const onAddAdmin = ({ name: _name, ...data }: OwnerForm) => {
    createUser.mutate({ ...data, role: "SYSTEM_ADMIN" }, { onSuccess: () => { setShowNewAdmin(false); adminForm.reset(); } });
  };

  const o = overview;
  return (
    <>
      <TopBar title="Overview" subtitle="Everything across every business" home />
      {isDesktop ? (
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        {requests.length > 0 && (
          <Card padding={false} className="overflow-hidden border-warn/40">
            <CardHeader
              title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-warn" /> Can't sign in</span>}
              subtitle="These owners asked for a new password"
              divided
            />
            <ul className="divide-y divide-line-soft">
              {requests.map(({ person, ids, at }) => (
                <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{person.firstName} {person.lastName}</p>
                      <p className="truncate text-[13px] text-fg-3">
                        {person.email} · {businessName(person.businessId)} · asked {whenText(at)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => ids.forEach((id) => markRead.mutate(id))}>Dismiss</Button>
                    <Button size="sm" onClick={() => actions.resetPassword(person, (p) => settle(p.id))}>
                      <KeyRound className="h-4 w-4" /> Set a new password
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {!o ? (
          <ListSkeleton rows={2} />
        ) : (
          <StatGrid>
            <StatTile label="Businesses" value={o.businesses} hint={`${o.stores} ${o.stores === 1 ? "store" : "stores"}`} to="/admin/businesses" />
            <StatTile
              label="People"
              value={o.people}
              hint={`${o.owners} owners · ${o.managers} managers · ${o.employees} staff${o.deactivated ? ` · ${o.deactivated} deactivated` : ""}`}
              to="/admin/people"
            />
            <StatTile label="Used Rota today" value={o.usedToday} hint={`${o.usedThisWeek} this week`} to="/admin/stats" />
            <StatTile label="Shifts this week" value={o.shiftsThisWeek} hint="On published rotas" to="/admin/stats" />
            <StatTile label="Open shifts" value={o.openShifts} hint="From today, no one on them yet" tone={o.openShifts ? "warn" : undefined} to="/admin/waiting?show=shifts" />
            <StatTile label="Holidays waiting" value={o.pendingHolidays} hint="Not yet approved or declined" tone={o.pendingHolidays ? "warn" : undefined} to="/admin/waiting?show=holidays" />
            <StatTile label="Draft rotas" value={o.draftRotas} hint="Current or future, not yet published" to="/admin/waiting?show=rotas" />
            <StatTile label="Phones with alerts" value={o.phones} hint={`${o.admins} ${o.admins === 1 ? "admin" : "admins"}`} />
          </StatGrid>
        )}

        {!!o?.attention.length && (
          <Card padding={false} className="overflow-hidden">
            <CardHeader
              title={<span className="flex items-center gap-2"><TriangleAlert className="h-4 w-4 text-warn" /> Might need a hand</span>}
              subtitle="Businesses that have gone quiet, aren't set up, or have things piling up"
              divided
            />
            <ul className="divide-y divide-line-soft">
              {o.attention.map((b) => (
                <li key={b.id}>
                  <Link to={`/admin/businesses/${b.id}`} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-canvas sm:px-5">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{b.name}</span>
                      <span className="block text-[13px] text-fg-2">{b.issues.join(" · ")}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 flex-shrink-0 text-fg-3" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {o && (
          <section>
            <div className="mb-2 flex items-baseline justify-between px-1">
              <h2 className="text-[15px] font-semibold">Last 12 weeks</h2>
              <Link to="/admin/stats" className="text-sm font-medium text-iris hover:underline">
                All statistics
              </Link>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <WeekChart metric="people" weeks={o.weeks} className="border border-line" />
              <WeekChart metric="shifts" weeks={o.weeks} className="border border-line" />
            </div>
          </section>
        )}

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><History className="h-4 w-4 text-fg-3" /> Latest activity</span>}
            divided
            actions={
              <Link to="/admin/activity" className="text-sm font-medium text-iris hover:underline">
                See all
              </Link>
            }
          />
          {!o ? <ListSkeleton rows={3} /> : <ActivityList items={o.recent} />}
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-fg-3" /> Admins</span>}
            subtitle="Can see and change everything, and help anyone who's locked out"
            divided
            actions={
              <Button size="sm" variant="secondary" onClick={() => setShowNewAdmin(true)}>
                <UserPlus className="h-4 w-4" /> Add admin
              </Button>
            }
          />
          {usersLoading ? (
            <ListSkeleton rows={1} />
          ) : (
            <ul className="divide-y divide-line-soft">
              {admins.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar userId={u.id} firstName={u.firstName} lastName={u.lastName} className={!u.active ? "opacity-50" : undefined} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{u.firstName} {u.lastName}</p>
                      <p className="truncate text-[13px] text-fg-3">{u.email}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {u.id === me ? <Badge variant="blue">You</Badge> : !u.active && <Badge variant="red">Deactivated</Badge>}
                    {/* Your own password is changed in Settings */}
                    {u.id !== me && <Menu label={`Options for ${u.firstName} ${u.lastName}`} items={actions.items(u)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!usersLoading && admins.length < 2 && (
            <p className="border-t border-line-soft px-4 py-3 text-[13px] text-fg-3 sm:px-5">
              You're the only admin. If you forget your password no one can reset it, so consider adding a second admin.
            </p>
          )}
        </Card>
      </div>
      ) : (
        <PhoneAdminOverview
          overview={o}
          requests={requests}
          admins={admins}
          me={me}
          usersLoading={usersLoading}
          businessName={businessName}
          onDismiss={(ids) => ids.forEach((id) => markRead.mutate(id))}
          onReset={(person) => actions.resetPassword(person, (p) => settle(p.id))}
          onAddAdmin={() => setShowNewAdmin(true)}
          itemsFor={(u) => actions.items(u)}
        />
      )}

      <Modal
        open={showNewAdmin}
        onClose={() => setShowNewAdmin(false)}
        dirty={adminForm.formState.isDirty}
        title="Add admin"
        description="They can see and change every business, so only add people you trust"
        footer={
          <div className={footerClass}>
            <Button variant="secondary" type="button" onClick={() => setShowNewAdmin(false)}>Cancel</Button>
            <Button type="submit" form="admin-new-admin-form" loading={createUser.isPending}>Add admin</Button>
          </div>
        }
      >
        <form id="admin-new-admin-form" onSubmit={adminForm.handleSubmit(onAddAdmin)} className="flex flex-col gap-4">
          <OwnerFields register={adminForm.register} />
        </form>
      </Modal>
      {actions.dialogs}
    </>
  );
}
