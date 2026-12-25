import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Menu } from "../../components/ui/Menu";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { compactFieldClass } from "../../components/ui/styles";
import { confirmAction } from "../../lib/confirm";
import { DeleteBusinessModal, RenameBusinessModal } from "../../components/admin/AdminDialogs";
import { usePersonActions } from "../../components/admin/usePersonActions";
import { AddPersonModal } from "../../components/admin/PeopleDialogs";
import { BillingSection, SetupSection } from "../../components/admin/BusinessSections";
import { usePauseBusiness } from "../../components/admin/usePauseBusiness";
import { ActivityList, NotesField, StatGrid, StatTile } from "../../components/admin/AdminParts";
import { footerClass, roleBadge, roleText, whenText } from "../../lib/adminFormat";
import {
  useAdminActivity,
  useAdminBusiness,
  useCreateStore,
  useDeleteStore,
  useExportBusiness,
  useRenameStore,
  useSetNotes,
  useSignOutBusiness,
} from "../../hooks/useAdmin";
import { useBusinesses, useSetFeatures } from "../../hooks/useBusinesses";
import { FeatureSwitches } from "../../components/admin/FeatureSwitches";
import { ArrowLeft, CirclePause, Download, Layers, LogIn, LogOut, MapPin, NotebookPen, Pencil, Plus, Store, Trash2, Users, CalendarDays, History, UserPlus } from "lucide-react";
import { term } from "../../lib/terms";
import type { MenuItem } from "../../components/ui/Menu";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminBusiness, PhoneAdminBusinessLoading } from "../../phone/Admin";
import { useGoBack } from "../../phone/nav";

const rangeText = (start: string, end: string) => {
  const s = new Date(start);
  const e = new Date(end);
  const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${day(s)} – ${day(e)}`;
};

// Everything about one business: stores, people, rotas and activity, and the power to change any of it
export function AdminBusinessPage() {
  const { id } = useParams<{ id: string }>();
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const { data: b, isLoading, isError } = useAdminBusiness(id);
  const { data: summaries } = useBusinesses();
  const activity = useAdminActivity({ businessId: id });
  const actions = usePersonActions();
  const createStore = useCreateStore();
  const renameStore = useRenameStore();
  const deleteStore = useDeleteStore();
  const signOutAll = useSignOutBusiness();
  const exportData = useExportBusiness();
  const setFeatures = useSetFeatures(id ?? "");
  const [storeDialog, setStoreDialog] = useState<{ id?: string; name: string } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [addingPerson, setAddingPerson] = useState(false);
  const pause = usePauseBusiness();
  const setNotes = useSetNotes();
  const goBack = useGoBack("/admin/businesses");
  const [search, setSearch] = useState("");
  const summary = summaries?.find((s) => s.id === id) ?? null;

  if (isLoading) return isDesktop ? <ListSkeleton rows={4} /> : <PhoneAdminBusinessLoading />;
  if (isError || !b) {
    if (!isDesktop) return <PhoneAdminBusinessLoading missing />;
    return (
      <div className="px-4 py-10 text-center text-sm text-fg-3 md:px-8">
        This business doesn't exist any more. <Link to="/admin/businesses" className="text-iris hover:underline">See all businesses</Link>
      </div>
    );
  }

  const owner = b.people.find((p) => p.role === "OWNER" && p.active);
  const people = b.people.filter((p) => `${p.firstName} ${p.lastName} ${p.email}`.toLowerCase().includes(search.toLowerCase()));
  const saveStore = () => {
    if (!storeDialog?.name.trim()) return;
    if (storeDialog.id) renameStore.mutate({ id: storeDialog.id, name: storeDialog.name }, { onSuccess: () => setStoreDialog(null) });
    else createStore.mutate({ businessId: b.id, name: storeDialog.name }, { onSuccess: () => setStoreDialog(null) });
  };
  const removeStore = (s: { id: string; name: string; _count: { users: number; rotas: number } }) =>
    confirmAction({
      title: `Delete ${s.name}?`,
      body: `${s._count.users} ${s._count.users === 1 ? "person loses" : "people lose"} their home ${term.store} and ${s._count.rotas} ${s._count.rotas === 1 ? "rota is" : "rotas are"} kept without ${term.aStore}. This can't be undone.`,
      confirmLabel: `Delete ${term.store}`,
    }).then((ok) => ok && deleteStore.mutate(s.id));
  const signEveryoneOut = () =>
    confirmAction({
      title: `Sign everyone at ${b.name} out?`,
      body: "Every person in the business goes back to the sign-in page within a few minutes. Passwords don't change.",
      confirmLabel: "Sign everyone out",
    }).then((ok) => ok && signOutAll.mutate(b.id));
  const menu: MenuItem[] = [
    { label: "Rename", icon: Pencil, onSelect: () => setRenaming(true) },
    pause.item(b),
    { label: "Download all its data", icon: Download, onSelect: () => exportData.mutate({ id: b.id, name: b.name }) },
    { label: "Sign everyone out", icon: LogOut, onSelect: signEveryoneOut },
    { label: "Delete business", icon: Trash2, onSelect: () => setDeleting(true), danger: true },
  ];

  return (
    <>
      {isDesktop ? (
      <>
      <TopBar
        eyebrow={
          <Link to="/admin/businesses" className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="h-3 w-3" /> Businesses
          </Link>
        }
        title={b.name}
        subtitle={`Since ${new Date(b.createdAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`}
        actions={
          <>
            {owner && (
              <Button onClick={() => actions.signInAs(owner)} loading={actions.signingIn}>
                <LogIn className="h-4 w-4" /> Open as {owner.firstName}
              </Button>
            )}
            <Menu label={`Options for ${b.name}`} items={menu} />
          </>
        }
      />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        {b.pausedAt && (
          <Card className="flex flex-wrap items-center justify-between gap-3 border-warn/40">
            <div className="flex items-center gap-3">
              <CirclePause className="h-5 w-5 flex-shrink-0 text-warn" />
              <div>
                <p className="text-sm font-medium">Paused since {whenText(b.pausedAt)}</p>
                <p className="text-[13px] text-fg-3">No one in it can sign in. Everything is kept, and you can still open it as the owner.</p>
              </div>
            </div>
            <Button size="sm" onClick={() => pause.toggle(b)}>Resume</Button>
          </Card>
        )}
        <StatGrid>
          <StatTile label={term.Stores} value={b.stores.length} />
          <StatTile label="People" value={b.people.length} hint={`${b.people.filter((p) => !p.active).length} deactivated`} />
          <StatTile label="Upcoming shifts" value={b.counts.upcomingShifts} hint="On published rotas" />
          <StatTile label="Open shifts" value={b.counts.openShifts} tone={b.counts.openShifts ? "warn" : undefined} to={`/admin/waiting?show=shifts&business=${b.id}`} />
          <StatTile label="Holidays waiting" value={b.counts.pendingHolidays} tone={b.counts.pendingHolidays ? "warn" : undefined} to={`/admin/waiting?show=holidays&business=${b.id}`} />
          <StatTile label="Templates" value={b.counts.templates} hint={`${b.counts.categories} roles`} />
        </StatGrid>

        <SetupSection b={b} />
        <BillingSection b={b} />

        <Card padding={false} className="overflow-hidden">
          <CardHeader title={<span className="flex items-center gap-2"><NotebookPen className="h-4 w-4 text-fg-3" /> Your notes</span>} subtitle="Only admins see these" divided />
          <NotesField key={b.adminNotes ?? ""} value={b.adminNotes ?? ""} onSave={(notes) => setNotes.mutate({ id: b.id, notes })} saving={setNotes.isPending} />
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><Layers className="h-4 w-4 text-fg-3" /> Extras on their plan</span>}
            subtitle={`${b.billing.plan ? `Add extras beyond ${b.billing.plan.name}. ` : ""}Turning one off hides it but keeps its data, so it's all there if you turn it back on. People see changes next time they open Rota.`}
            divided
          />
          <div className="px-4 py-1 sm:px-5">
            <FeatureSwitches value={b.features} onChange={(f) => setFeatures.mutate(f)} planned={b.billing.plan ?? undefined} />
          </div>
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><Store className="h-4 w-4 text-fg-3" /> {term.Stores}</span>}
            divided
            actions={
              <Button size="sm" variant="secondary" onClick={() => setStoreDialog({ name: "" })}>
                <Plus className="h-4 w-4" /> Add {term.store}
              </Button>
            }
          />
          {!b.stores.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">No {term.stores} yet.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {b.stores.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <MapPin className="h-4 w-4 flex-shrink-0 text-fg-3" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{s.name}</p>
                      <p className="text-[13px] text-fg-3">
                        {s._count.users} {s._count.users === 1 ? "person" : "people"} · {s._count.rotas} {s._count.rotas === 1 ? "rota" : "rotas"}
                      </p>
                    </div>
                  </div>
                  <Menu
                    label={`Options for ${s.name}`}
                    items={[
                      { label: "Rename", icon: Pencil, onSelect: () => setStoreDialog({ id: s.id, name: s.name }) },
                      { label: `Delete ${term.store}`, icon: Trash2, onSelect: () => removeStore(s), danger: true },
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-fg-3" /> People</span>}
            divided
            actions={
              <>
                {b.people.length > 6 && (
                  <input
                    type="search"
                    aria-label="Search people"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search people"
                    className={`${compactFieldClass} w-[180px]`}
                  />
                )}
                <Button size="sm" variant="secondary" onClick={() => setAddingPerson(true)}>
                  <UserPlus className="h-4 w-4" /> Add someone
                </Button>
              </>
            }
          />
          {!people.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">No people found.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {people.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} className={!p.active ? "opacity-50" : undefined} />
                      <div className="min-w-0">
                        <Link to={`/admin/people/${p.id}`} className="text-sm font-medium hover:underline">
                          {p.firstName} {p.lastName}
                        </Link>
                        <p className="truncate text-[13px] text-fg-3">
                          {p.email}
                          {p.location ? ` · ${p.location.name}` : ""}
                          {" · "}
                          {p.lastActiveAt ? `used ${whenText(p.lastActiveAt)}` : "not signed in"}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant={roleBadge(p)}>{roleText(p)}</Badge>
                      {!p.active && <Badge variant="red">Deactivated</Badge>}
                      <Menu label={`Options for ${p.firstName} ${p.lastName}`} items={actions.items(p)} />
                    </div>
                  </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader title={<span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-fg-3" /> Recent rotas</span>} divided />
          {!b.rotas.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">No rotas yet.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {b.rotas.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {r.location?.name ?? `No ${term.store}`} · {rangeText(r.startDate, r.endDate)}
                    </p>
                    <p className="text-[13px] text-fg-3">{r._count.shifts} {r._count.shifts === 1 ? "shift" : "shifts"}</p>
                  </div>
                  <Badge variant={r.status === "PUBLISHED" ? "green" : "yellow"}>{r.status === "PUBLISHED" ? "Published" : "Draft"}</Badge>
                </li>
              ))}
            </ul>
          )}
          {owner && (
            <p className="border-t border-line-soft px-4 py-3 text-[13px] text-fg-3 sm:px-5">
              To change a rota, open the business as {owner.firstName} and use the rota builder.
            </p>
          )}
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader title={<span className="flex items-center gap-2"><History className="h-4 w-4 text-fg-3" /> Activity</span>} divided />
          {activity.isLoading ? (
            <ListSkeleton rows={3} />
          ) : (
            <ActivityList items={activity.data?.pages.flatMap((p) => p.items) ?? []} showBusiness={false} />
          )}
          {activity.hasNextPage && (
            <div className="border-t border-line-soft px-4 py-2.5 sm:px-5">
              <Button size="sm" variant="ghost" onClick={() => activity.fetchNextPage()} loading={activity.isFetchingNextPage}>
                Show older
              </Button>
            </div>
          )}
        </Card>
      </div>
      </>
      ) : (
        <PhoneAdminBusiness
          b={b}
          owner={owner}
          activity={{
            items: activity.data?.pages.flatMap((p) => p.items) ?? [],
            loading: activity.isLoading,
            more: !!activity.hasNextPage,
            loadingMore: activity.isFetchingNextPage,
            loadMore: () => activity.fetchNextPage(),
          }}
          onOpenAs={() => owner && actions.signInAs(owner)}
          signingIn={actions.signingIn}
          onFeatures={(f) => setFeatures.mutate(f)}
          onAddStore={() => setStoreDialog({ name: "" })}
          onRenameStore={(s) => setStoreDialog({ id: s.id, name: s.name })}
          onDeleteStore={removeStore}
          onExport={() => exportData.mutate({ id: b.id, name: b.name })}
          onAddPerson={() => setAddingPerson(true)}
          onResume={() => pause.toggle(b)}
          onNotes={(notes) => setNotes.mutate({ id: b.id, notes })}
          menu={menu}
        />
      )}

      <Modal
        open={!!storeDialog}
        onClose={() => setStoreDialog(null)}
        title={storeDialog?.id ? `Rename ${term.store}` : `Add ${term.aStore} to ${b.name}`}
        footer={
          <div className={footerClass}>
            <Button variant="secondary" type="button" onClick={() => setStoreDialog(null)}>Cancel</Button>
            <Button type="submit" form="admin-store-form" loading={createStore.isPending || renameStore.isPending} disabled={!storeDialog?.name.trim()}>
              {storeDialog?.id ? "Rename" : `Add ${term.store}`}
            </Button>
          </div>
        }
      >
        <form
          id="admin-store-form"
          onSubmit={(e) => {
            e.preventDefault();
            saveStore();
          }}
        >
          <Input
            id="adminStoreName"
            label={`${term.Store} name`}
            autoComplete="off"
            value={storeDialog?.name ?? ""}
            onChange={(e) => setStoreDialog((d) => (d ? { ...d, name: e.target.value } : d))}
          />
        </form>
      </Modal>
      <RenameBusinessModal business={renaming ? summary : null} onClose={() => setRenaming(false)} />
      <DeleteBusinessModal business={deleting ? summary : null} onClose={() => setDeleting(false)} onDeleted={() => (isDesktop ? navigate("/admin/businesses", { replace: true }) : goBack())} />
      <AddPersonModal open={addingPerson} business={b} onClose={() => setAddingPerson(false)} />
      {actions.dialogs}
    </>
  );
}
