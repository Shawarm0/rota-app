import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { OwnerFields, type OwnerForm } from "../../components/admin/AdminDialogs";
import { usePersonActions } from "../../components/admin/usePersonActions";
import { footerClass, whenText } from "../../lib/adminFormat";
import { ActivityList } from "../../components/admin/AdminParts";
import { Item, Section, Tag, Tile, Tiles } from "../../components/admin/Adaptive";
import { PaymentModal } from "../../components/admin/BillingDialogs";
import type { BusinessBill } from "../../api/admin.api";
import { SETUP, billingLine, billingTag, money, priceText } from "../../lib/billing";
import clsx from "clsx";
import { useUsers, useCreateUser } from "../../hooks/useUsers";
import { useBusinesses } from "../../hooks/useBusinesses";
import { useNotifications, useMarkRead } from "../../hooks/useNotifications";
import { useAdminOverview } from "../../hooks/useAdmin";
import { useAuthStore } from "../../stores/authStore";
import { KeyRound, ListChecks, ShieldCheck, TriangleAlert, UserPlus, History, Wallet } from "lucide-react";
import type { User } from "../../types";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneLatestActivity } from "../../phone/Admin";

// The system admin's home: how everything is doing, who needs help, and the admin accounts
export function AdminPage() {
  const isDesktop = useIsDesktop();
  const signedIn = useAuthStore((s) => s.user);
  const me = signedIn?.id;
  const [paying, setPaying] = useState<BusinessBill | null>(null);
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
  const waiting = o ? o.pendingHolidays + o.openShifts + o.draftRotas : 0;
  const m = o?.money;
  const twoStepOff = signedIn?.twoStep && !signedIn.twoStep.on;
  return (
    <>
      <TopBar title="Overview" subtitle="Everything across every business" home />
      <div className="max-w-[1000px] px-4 pb-6 md:flex md:flex-col md:gap-5 md:px-8 md:pb-10">
        {requests.length > 0 && (
          <Section title="Can't sign in" icon={KeyRound} tone="warn" subtitle="These owners asked for a new password">
            {requests.map(({ person, ids, at }) => (
              <Item
                key={person.id}
                leading={<Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} />}
                title={`${person.firstName} ${person.lastName}`}
                subtitle={`${businessName(person.businessId)} · asked ${whenText(at)}`}
                actions={[
                  { label: "Set a new password", icon: KeyRound, primary: true, onSelect: () => actions.resetPassword(person, (p) => settle(p.id)) },
                  { label: "Dismiss", onSelect: () => ids.forEach((id) => markRead.mutate(id)) },
                ]}
              />
            ))}
          </Section>
        )}

        {!o || !m ? (
          <ListSkeleton rows={2} />
        ) : (
          <Tiles>
            <Tile label="Coming in" value={money(m.monthlyPence)} hint={`a month, from ${m.paying} ${m.paying === 1 ? "business" : "businesses"}`} to="/admin/plans" />
            <Tile label="Received this month" value={money(m.receivedPence)} hint={`${m.payments} ${m.payments === 1 ? "payment" : "payments"}`} to="/admin/plans" />
            <Tile label="On trial" value={m.trials} hint={m.trials ? `${money(m.trialPence)} a month if they stay` : "No trials"} to="/admin/plans" />
            <Tile label="Waiting" value={waiting} hint={`${o.openShifts} open shifts · ${o.pendingHolidays} holidays · ${o.draftRotas} drafts`} to="/admin/waiting" />
            <Tile label="Businesses" value={o.businesses} hint={`${o.stores} ${o.stores === 1 ? "store" : "stores"}`} to="/admin/businesses" />
            <Tile label="People" value={o.people} hint={`${o.owners} owners · ${o.managers} managers · ${o.employees} staff`} to="/admin/people" />
            <Tile label="Used Rota today" value={o.usedToday} hint="people" />
            <Tile label="Used it this week" value={o.usedThisWeek} hint={o.people ? `${Math.round((o.usedThisWeek / o.people) * 100)}% of everyone` : undefined} />
          </Tiles>
        )}

        {twoStepOff && (
          <Section title="Protect your account" icon={ShieldCheck}>
            <Item title="Turn on two-step sign-in" subtitle="Your password opens every business. Add a code from your phone, so a stolen password isn't enough." to={isDesktop ? "/settings#two-step" : "/settings/two-step"} />
          </Section>
        )}

        {!!o?.chase.length && (
          <Section title="Money to chase" icon={Wallet} tone="warn" subtitle="Late payments, and trials that are over or nearly">
            {o.chase.map((b) => {
              const tag = billingTag(b);
              return (
                <Item
                  key={b.id}
                  to={`/admin/businesses/${b.id}`}
                  state={{ backLabel: "Overview" }}
                  title={b.name}
                  subtitle={`${b.plan}, ${priceText(b)} · ${billingLine(b)}`}
                  value={<Tag tone={tag.tone}>{tag.label}</Tag>}
                  actions={isDesktop ? [{ label: "Mark as paid", onSelect: () => setPaying(b) }] : []}
                />
              );
            })}
          </Section>
        )}

        {!!o?.trouble.length && (
          <Section title="Trouble signing in" icon={KeyRound} tone="warn" subtitle="Tried three times or more this week and didn't get in. Open one to see why.">
            {o.trouble.map((p) => (
              <Item key={p.id} to={`/admin/people/${p.id}`} state={{ backLabel: "Overview" }} leading={<Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} />} title={`${p.firstName} ${p.lastName}`} subtitle={[p.business, `${p.tries} tries, last ${whenText(p.lastTry)}`].filter(Boolean).join(" · ")} />
            ))}
          </Section>
        )}

        {!!o?.setup.length && (
          <Section title="Getting set up" icon={ListChecks} subtitle="Businesses that haven't published their first rota with staff on it yet">
            {o.setup.map((b) => (
              <Item
                key={b.id}
                to={`/admin/businesses/${b.id}`}
                state={{ backLabel: "Overview" }}
                title={b.name}
                subtitle={`Waiting for ${SETUP.find((s) => !b.steps[s.id])?.next} · joined ${whenText(b.createdAt)}`}
                value={
                  <span className="flex items-center gap-2">
                    <span className="hidden gap-[3px] md:flex" aria-hidden="true">
                      {SETUP.map((s) => <span key={s.id} className={clsx("h-1.5 w-3 rounded-full", b.steps[s.id] ? "bg-ok" : "bg-line")} />)}
                    </span>
                    {b.done} of {SETUP.length}
                  </span>
                }
              />
            ))}
          </Section>
        )}

        {!!o?.attention.length && (
          <Section title="Might need a hand" icon={TriangleAlert} subtitle="Gone quiet, or things are piling up">
            {o.attention.map((b) => (
              <Item key={b.id} to={`/admin/businesses/${b.id}`} state={{ backLabel: "Overview" }} title={b.name} subtitle={b.issues.join(" · ")} />
            ))}
          </Section>
        )}

        {isDesktop ? (
          <Card padding={false} className="overflow-hidden">
            <CardHeader
              title={<span className="flex items-center gap-2"><History className="h-4 w-4 text-fg-3" /> Latest activity</span>}
              divided
              actions={<Link to="/admin/activity" className="text-sm font-medium text-iris hover:underline">See all</Link>}
            />
            {!o ? <ListSkeleton rows={3} /> : <ActivityList items={o.recent} />}
          </Card>
        ) : (
          <PhoneLatestActivity items={o?.recent} />
        )}

        <Section
          title="Admins"
          icon={ShieldCheck}
          loading={usersLoading}
          subtitle={!usersLoading && admins.length < 2 ? "You're the only admin. If you forget your password no one can reset it, so consider adding a second admin." : "Can see and change everything, and help anyone who's locked out"}
          action={{ label: "Add admin", icon: UserPlus, onSelect: () => setShowNewAdmin(true) }}
        >
          {admins.map((u) => (
            <Item
              key={u.id}
              leading={<Avatar userId={u.id} firstName={u.firstName} lastName={u.lastName} className={!u.active ? "opacity-50" : undefined} />}
              title={`${u.firstName} ${u.lastName}`}
              subtitle={u.email}
              value={u.id === me ? <Tag tone="iris">You</Tag> : !u.active ? <Tag tone="bad">Deactivated</Tag> : undefined}
              // Your own password is changed in Settings
              actions={u.id === me ? [] : actions.items(u)}
            />
          ))}
        </Section>
      </div>
      <PaymentModal business={paying} onClose={() => setPaying(null)} />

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
