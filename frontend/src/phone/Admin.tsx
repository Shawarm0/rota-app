import { useState, type ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  ChevronsUpDown,
  Eraser,
  Download,
  KeyRound,
  LogIn,
  Mail,
  MapPin,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Sun,
  Trash2,
  TriangleAlert,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Avatar } from "../components/ui/Avatar";
import { Switch } from "../components/ui/Switch";
import type { MenuItem } from "../components/ui/Menu";
import { PhonePage, BarButton, Group, Row, SearchField, PhoneEmpty, PhoneLoading, Pill, BigButton } from "./ui";
import { SwipeRow } from "./SwipeRow";
import { ActionSheet } from "./ActionSheet";
import { describeActivity, formatActivityDate, formatActivityTime } from "../lib/activity";
import { dayWords, isQuiet, roleText, whenText } from "../lib/adminFormat";
import { WeekChart } from "../components/admin/WeekChart";
import { NotesField } from "../components/admin/AdminParts";
import { useBulkActions } from "../components/admin/useBulkActions";
import { FeatureSwitches } from "../components/admin/FeatureSwitches";
import { term } from "../lib/terms";
import { useUsers } from "../hooks/useUsers";
import { useBusinesses } from "../hooks/useBusinesses";
import { useActivityActions, useAdminActivity, useAdminLastUsed, useAdminSystem } from "../hooks/useAdmin";
import { ACTION_NAMES } from "../pages/admin/AdminActivityPage";
import { ROLES, readText, type Announcement } from "../pages/admin/AdminAnnouncePage";
import { uptimeText, useHousekeeping } from "../pages/admin/AdminSystemPage";
import type { AdminActivityEntry, AdminBusiness, AdminOverview, AdminPerson, AdminPersonRow } from "../api/admin.api";
import type { BusinessSummary } from "../api/business.api";
import type { User } from "../types";

// The system admin's screens on a phone: lists whose rows open a page for each business and person,
// "…" as a sheet from the bottom, and the same dialogs as on desktop for changing anything.

// Where a row was opened from, so the next page's back button says so
type BackState = { backLabel?: string };
const useBackLabel = (fallback: string) => (useLocation().state as BackState | null)?.backLabel ?? fallback;

function StatGrid({ children }: { children: ReactNode }) {
  return <div className="mb-6 grid grid-cols-2 gap-2.5">{children}</div>;
}

function Stat({ label, value, hint, to, tone }: { label: string; value: ReactNode; hint?: ReactNode; to?: string; tone?: "warn" }) {
  const body = (
    <>
      <p className="text-[13px] text-fg-3">{label}</p>
      <p className={clsx("tnum mt-0.5 text-[26px] font-semibold leading-8 tracking-[-0.01em]", tone === "warn" && "text-warn")}>{value}</p>
      {hint && <p className="mt-0.5 text-[12px] leading-4 text-fg-3">{hint}</p>}
    </>
  );
  const cls = "block rounded-card bg-white px-4 py-3";
  return to ? (
    <Link to={to} className={clsx(cls, "active:bg-line-soft")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// A row whose value is picked from the phone's own list (the wheel on an iPhone)
export function SelectRow({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const current = options.find((o) => o.value === value)?.label ?? options[0]?.label;
  return (
    <label className="relative flex min-h-[50px] items-center gap-3 px-4 py-2.5 active:bg-line-soft">
      <span className="flex-1 text-[16px]">{label}</span>
      <span className="max-w-[60%] truncate text-[15px] text-fg-3">{current}</span>
      <ChevronsUpDown className="h-4 w-4 flex-shrink-0 text-fg-3/70" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

// One entry of the activity log; opens the person's page
function ActivityItem({ entry, showBusiness }: { entry: AdminActivityEntry; showBusiness: boolean }) {
  const { summary, detail } = describeActivity(entry);
  const admin = entry.user.role === "SYSTEM_ADMIN";
  const body = (
    <>
      <Avatar userId={entry.user.id} firstName={entry.user.firstName} lastName={entry.user.lastName} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-5">
          <span className="font-semibold">
            {entry.user.firstName} {entry.user.lastName}
          </span>{" "}
          {summary}
        </span>
        {detail && <span className="mt-0.5 block truncate text-[13px] text-fg-2">{detail}</span>}
        <span className="mt-0.5 block text-[12px] text-fg-3">
          {formatActivityTime(entry.createdAt)}
          {showBusiness && entry.user.business && ` · ${entry.user.business.name}`}
          {admin && " · Admin"}
        </span>
        {entry.impersonatedBy && (
          <span className="mt-0.5 block text-[12px] text-warn">
            Done by {entry.impersonatedBy.firstName} {entry.impersonatedBy.lastName} (admin) signed in as them
          </span>
        )}
      </span>
    </>
  );
  const cls = "flex gap-3 px-4 py-3";
  return admin ? (
    <div className={cls}>{body}</div>
  ) : (
    <Link to={`/admin/people/${entry.user.id}`} state={{ backLabel: "Activity" }} className={clsx(cls, "active:bg-line-soft")}>
      {body}
    </Link>
  );
}

function PersonLeading({ p }: { p: { id: string; firstName: string; lastName: string; active?: boolean } }) {
  return <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} className={p.active === false ? "opacity-50" : undefined} />;
}

function rolePill(p: { role: string; isAssistantManager?: boolean; active?: boolean }) {
  if (p.active === false) return <Pill tone="bad">Deactivated</Pill>;
  return <Pill tone={p.role === "OWNER" || p.role === "MANAGER" ? "iris" : "gray"}>{roleText(p)}</Pill>;
}

// The "…" actions as a group of rows at the end of a page
function ActionRows({ items }: { items: MenuItem[] }) {
  const shown = items.filter((i) => !i.hidden);
  if (!shown.length) return null;
  return (
    <Group>
      {shown.map((i) => (
        <Row key={i.label} icon={i.icon} title={i.label} tone={i.danger ? "danger" : "accent"} onClick={i.onSelect} disabled={i.disabled} chevron={false} />
      ))}
    </Group>
  );
}

const actionCls = "flex flex-1 flex-col items-center gap-1 rounded-[12px] bg-white py-2.5 text-[12px] font-medium text-iris active:bg-line-soft disabled:text-fg-3/60";

// --- Overview ---

export interface PasswordRequest {
  person: User;
  ids: string[];
  at: string;
}

export function PhoneAdminOverview({
  overview: o,
  requests,
  admins,
  me,
  usersLoading,
  businessName,
  onDismiss,
  onReset,
  onAddAdmin,
  itemsFor,
}: {
  overview?: AdminOverview;
  requests: PasswordRequest[];
  admins: User[];
  me?: string;
  usersLoading: boolean;
  businessName: (id: string | null) => string;
  onDismiss: (ids: string[]) => void;
  onReset: (person: User) => void;
  onAddAdmin: () => void;
  itemsFor: (u: User) => MenuItem[];
}) {
  const [options, setOptions] = useState<User | null>(null);
  const [request, setRequest] = useState<PasswordRequest | null>(null);
  return (
    <div className="px-4 pb-6">
      {requests.length > 0 && (
        <Group header={<span className="text-warn">Can't sign in</span>} footer="Tap to set a new password or dismiss it. Swipe left to dismiss.">
          {requests.map(({ person, ids, at }) => (
            <SwipeRow key={person.id} trailing={{ label: "Dismiss", tone: "gray", onAction: () => onDismiss(ids) }}>
              <Row
                leading={<PersonLeading p={person} />}
                title={`${person.firstName} ${person.lastName}`}
                subtitle={`${businessName(person.businessId)} · asked ${whenText(at)}`}
                value={<KeyRound className="h-4 w-4 text-warn" />}
                onClick={() => setRequest({ person, ids, at })}
                chevron
              />
            </SwipeRow>
          ))}
        </Group>
      )}
      <ActionSheet
        open={!!request}
        onClose={() => setRequest(null)}
        title={request ? `${request.person.firstName} ${request.person.lastName} can't sign in` : undefined}
        items={
          request
            ? [
                { label: "Set a new password", icon: KeyRound, onSelect: () => onReset(request.person) },
                { label: "Dismiss", icon: X, onSelect: () => onDismiss(request.ids) },
              ]
            : []
        }
      />

      {!o ? (
        <PhoneLoading rows={2} />
      ) : (
        <StatGrid>
          <Stat label="Businesses" value={o.businesses} hint={`${o.stores} ${o.stores === 1 ? "store" : "stores"}`} to="/admin/businesses" />
          <Stat label="People" value={o.people} hint={`${o.owners} owners · ${o.managers} managers · ${o.employees} staff`} to="/admin/people" />
          <Stat label="Used Rota today" value={o.usedToday} hint={`${o.usedThisWeek} this week`} to="/admin/stats" />
          <Stat label="Shifts this week" value={o.shiftsThisWeek} hint="On published rotas" to="/admin/stats" />
          <Stat label="Open shifts" value={o.openShifts} hint="From today, no one on them" tone={o.openShifts ? "warn" : undefined} to="/admin/waiting?show=shifts" />
          <Stat label="Holidays waiting" value={o.pendingHolidays} hint="Not yet decided" tone={o.pendingHolidays ? "warn" : undefined} to="/admin/waiting?show=holidays" />
          <Stat label="Draft rotas" value={o.draftRotas} hint="Not yet published" to="/admin/waiting?show=rotas" />
          <Stat label="Phones with alerts" value={o.phones} hint={`${o.admins} ${o.admins === 1 ? "admin" : "admins"}${o.deactivated ? ` · ${o.deactivated} deactivated` : ""}`} />
        </StatGrid>
      )}

      {!!o?.attention.length && (
        <Group header="Might need a hand">
          {o.attention.map((b) => (
            <Row key={b.id} icon={TriangleAlert} to={`/admin/businesses/${b.id}`} state={{ backLabel: "Overview" } satisfies BackState} title={b.name} subtitle={b.issues.join(" · ")} />
          ))}
        </Group>
      )}

      {o && (
        <section className="mb-6">
          <h2 className="px-4 pb-1.5 text-[13px] font-medium text-fg-3">Last 12 weeks</h2>
          <div className="flex flex-col gap-2.5">
            <WeekChart metric="people" weeks={o.weeks} />
            <div className="overflow-hidden rounded-card bg-white">
              <Row title="All statistics" to="/admin/stats" tone="accent" />
            </div>
          </div>
        </section>
      )}

      <Group header="Latest activity">
        {!o ? (
          <PhoneLoading rows={3} />
        ) : o.recent.length ? (
          o.recent.slice(0, 5).map((e) => <ActivityItem key={e.id} entry={e} showBusiness />)
        ) : (
          <Row title="Nothing yet" />
        )}
        <Row title="See all activity" to="/admin/activity" tone="accent" />
      </Group>

      <Group
        header="Admins"
        footer={!usersLoading && admins.length < 2 ? "You're the only admin. If you forget your password no one can reset it, so consider adding a second admin." : "Can see and change everything, and help anyone who's locked out."}
      >
        {usersLoading ? (
          <PhoneLoading rows={1} />
        ) : (
          admins.map((u) => (
            <Row
              key={u.id}
              leading={<PersonLeading p={u} />}
              title={`${u.firstName} ${u.lastName}`}
              subtitle={u.email}
              value={u.id === me ? <Pill tone="iris">You</Pill> : !u.active ? <Pill tone="bad">Deactivated</Pill> : undefined}
              // Your own password is changed in Settings
              onClick={u.id === me ? undefined : () => setOptions(u)}
              chevron={u.id !== me}
            />
          ))
        )}
        <Row icon={UserPlus} title="Add admin" tone="accent" onClick={onAddAdmin} chevron={false} />
      </Group>
      <ActionSheet open={!!options} onClose={() => setOptions(null)} title={options ? `${options.firstName} ${options.lastName}` : undefined} items={options ? itemsFor(options) : []} />
    </div>
  );
}

// --- Businesses ---

export function PhoneAdminBusinesses({ businesses, loading, onNew, itemsFor }: { businesses?: BusinessSummary[]; loading: boolean; onNew: () => void; itemsFor: (b: BusinessSummary) => MenuItem[] }) {
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<BusinessSummary | null>(null);
  const searchable = (businesses?.length ?? 0) > 3;
  const q = searchable ? search.toLowerCase() : "";
  const shown = (businesses ?? []).filter((b) =>
    `${b.name} ${b.users.map((o) => `${o.firstName} ${o.lastName} ${o.email}`).join(" ")} ${b.locations.map((l) => l.name).join(" ")}`.toLowerCase().includes(q),
  );
  return (
    <PhonePage
      title="Businesses"
      subtitle={businesses ? `${businesses.length} ${businesses.length === 1 ? "business" : "businesses"}` : undefined}
      right={
        <BarButton label="New business" onClick={onNew}>
          <Plus className="h-6 w-6" />
        </BarButton>
      }
      header={searchable ? <SearchField value={search} onChange={setSearch} placeholder={`Business, owner or ${term.store}`} label="Search businesses" /> : undefined}
    >
      {loading ? (
        <PhoneLoading rows={4} />
      ) : !shown.length ? (
        <PhoneEmpty icon={Building2} title={businesses?.length ? "No businesses match" : "No businesses yet"} />
      ) : (
        <Group footer="Swipe left for more, such as opening it as the owner.">
          {shown.map((b) => (
            <SwipeRow key={b.id} trailing={{ label: "More", icon: MoreHorizontal, tone: "gray", onAction: () => setOptions(b) }}>
              <Row
                to={`/admin/businesses/${b.id}`}
                state={{ backLabel: "Businesses" } satisfies BackState}
                leading={
                  <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[11px] bg-iris-soft text-[14px] font-semibold text-iris-ink">
                    {b.name.slice(0, 2).toUpperCase()}
                  </span>
                }
                title={b.name}
                subtitle={
                  <>
                    {b.users.length ? b.users.map((o) => `${o.firstName} ${o.lastName}`).join(", ") : "No owner"} · {b._count.users} {b._count.users === 1 ? "person" : "people"}
                    <br />
                    {b.pausedAt ? "Paused" : b.lastActiveAt ? `Last used ${whenText(b.lastActiveAt)}` : "No one signed in"}
                  </>
                }
              />
            </SwipeRow>
          ))}
        </Group>
      )}
      <ActionSheet open={!!options} onClose={() => setOptions(null)} title={options?.name} items={options ? itemsFor(options) : []} />
    </PhonePage>
  );
}

// --- One business ---

const rangeText = (start: string, end: string) => {
  const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${day(start)} – ${day(end)}`;
};

export function PhoneAdminBusinessLoading({ missing }: { missing?: boolean }) {
  return (
    <PhonePage title="Business" large={false} back={{ to: "/admin/businesses", label: "Businesses" }}>
      {missing ? (
        <PhoneEmpty icon={Building2} title="Not found">
          This business doesn't exist any more.
        </PhoneEmpty>
      ) : (
        <PhoneLoading rows={4} />
      )}
    </PhonePage>
  );
}

export function PhoneAdminBusiness({
  b,
  owner,
  activity,
  onOpenAs,
  signingIn,
  onFeatures,
  onAddStore,
  onAddPerson,
  onRenameStore,
  onDeleteStore,
  onExport,
  onResume,
  onNotes,
  menu,
}: {
  b: AdminBusiness;
  owner?: AdminPersonRow;
  activity: { items: AdminActivityEntry[]; loading: boolean; more: boolean; loadingMore: boolean; loadMore: () => void };
  onOpenAs: () => void;
  signingIn: boolean;
  onFeatures: (features: string[]) => void;
  onAddStore: () => void;
  onAddPerson: () => void;
  onRenameStore: (s: AdminBusiness["stores"][number]) => void;
  onDeleteStore: (s: AdminBusiness["stores"][number]) => void;
  onExport: () => void;
  onResume: () => void;
  onNotes: (notes: string) => void;
  menu: MenuItem[];
}) {
  const [search, setSearch] = useState("");
  const [store, setStore] = useState<AdminBusiness["stores"][number] | null>(null);
  const backLabel = useBackLabel("Businesses");
  const searchable = b.people.length > 6;
  const q = searchable ? search.toLowerCase() : "";
  const people = b.people.filter((p) => `${p.firstName} ${p.lastName} ${p.email}`.toLowerCase().includes(q));
  const deactivated = b.people.filter((p) => !p.active).length;
  return (
    <PhonePage
      title={b.name}
      back={{ to: "/admin/businesses", label: backLabel }}
      hero={
        <div className="flex flex-col items-center pb-5 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-[22px] bg-iris-soft text-[26px] font-semibold text-iris-ink">{b.name.slice(0, 2).toUpperCase()}</span>
          <h1 className="mt-3 text-[24px] font-bold leading-7 tracking-[-0.01em]">{b.name}</h1>
          <p className="mt-0.5 text-[15px] text-fg-3">Since {new Date(b.createdAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
        </div>
      }
    >
      {b.pausedAt && (
        <Group footer="No one in it can sign in. You can still open it as the owner.">
          <Row icon={TriangleAlert} title="Paused" subtitle={`Since ${whenText(b.pausedAt)}`} value={<span className="font-semibold text-iris">Resume</span>} onClick={onResume} chevron={false} />
        </Group>
      )}

      <div className="mb-6 flex gap-2">
        <button type="button" className={actionCls} onClick={onOpenAs} disabled={!owner || signingIn}>
          <LogIn className="h-5 w-5" /> {owner ? `Open as ${owner.firstName}` : "No owner"}
        </button>
        <button type="button" className={actionCls} onClick={onAddStore}>
          <Plus className="h-5 w-5" /> Add {term.store}
        </button>
        <button type="button" className={actionCls} onClick={onExport}>
          <Download className="h-5 w-5" /> Download
        </button>
      </div>

      <StatGrid>
        <Stat label={term.Stores} value={b.stores.length} />
        <Stat label="People" value={b.people.length} hint={deactivated ? `${deactivated} deactivated` : undefined} />
        <Stat label="Upcoming shifts" value={b.counts.upcomingShifts} hint="On published rotas" />
        <Stat label="Open shifts" value={b.counts.openShifts} tone={b.counts.openShifts ? "warn" : undefined} to={`/admin/waiting?show=shifts&business=${b.id}`} />
        <Stat label="Holidays waiting" value={b.counts.pendingHolidays} tone={b.counts.pendingHolidays ? "warn" : undefined} to={`/admin/waiting?show=holidays&business=${b.id}`} />
        <Stat label="Templates" value={b.counts.templates} hint={`${b.counts.categories} roles`} />
      </StatGrid>

      <Group>
        <Row icon={BarChart3} title="Statistics, week by week" to={`/admin/stats?business=${b.id}`} />
      </Group>

      <Group header="Your notes" footer="Only admins see these.">
        <NotesField phone key={b.adminNotes ?? ""} value={b.adminNotes ?? ""} onSave={onNotes} />
      </Group>

      <Group header="Extras on their plan" footer="Turning one off hides it but keeps its data. People see changes next time they open Rota.">
        <FeatureSwitches phone value={b.features} onChange={onFeatures} />
      </Group>

      <Group header={term.Stores} footer={b.stores.length ? `Tap to rename or delete. Swipe left to delete.` : undefined}>
        {b.stores.map((s) => (
          <SwipeRow key={s.id} trailing={{ label: "Delete", tone: "bad", onAction: () => onDeleteStore(s) }}>
            <Row
              icon={MapPin}
              title={s.name}
              subtitle={`${s._count.users} ${s._count.users === 1 ? "person" : "people"} · ${s._count.rotas} ${s._count.rotas === 1 ? "rota" : "rotas"}`}
              onClick={() => setStore(s)}
              chevron={false}
            />
          </SwipeRow>
        ))}
        <Row icon={Plus} title={`Add ${term.aStore}`} tone="accent" onClick={onAddStore} chevron={false} />
      </Group>
      <ActionSheet
        open={!!store}
        onClose={() => setStore(null)}
        title={store?.name}
        items={
          store
            ? [
                { label: "Rename", icon: Pencil, onSelect: () => onRenameStore(store) },
                { label: `Delete ${term.store}`, icon: Trash2, onSelect: () => onDeleteStore(store), danger: true },
              ]
            : []
        }
      />

      {searchable && (
        <div className="mb-2">
          <SearchField value={search} onChange={setSearch} placeholder="Search people" />
        </div>
      )}
      <Group header={`People · ${b.people.length}`}>
        {people.length ? (
          people.map((p) => (
            <Row
              key={p.id}
              to={`/admin/people/${p.id}`}
              state={{ backLabel: b.name } satisfies BackState}
              leading={<PersonLeading p={p} />}
              title={`${p.firstName} ${p.lastName}`}
              subtitle={[p.location?.name, p.lastActiveAt ? `used ${whenText(p.lastActiveAt)}` : "not signed in"].filter(Boolean).join(" · ")}
              value={rolePill(p)}
            />
          ))
        ) : (
          <Row title="No people found" />
        )}
        <Row icon={UserPlus} title="Add someone" tone="accent" onClick={onAddPerson} chevron={false} />
      </Group>

      <Group header="Recent rotas" footer={owner ? `To change a rota, open the business as ${owner.firstName} and use the rota builder.` : undefined}>
        {b.rotas.length ? (
          b.rotas.map((r) => (
            <Row
              key={r.id}
              icon={CalendarDays}
              title={`${r.location?.name ?? `No ${term.store}`} · ${rangeText(r.startDate, r.endDate)}`}
              subtitle={`${r._count.shifts} ${r._count.shifts === 1 ? "shift" : "shifts"}`}
              value={<Pill tone={r.status === "PUBLISHED" ? "ok" : "warn"}>{r.status === "PUBLISHED" ? "Published" : "Draft"}</Pill>}
            />
          ))
        ) : (
          <Row title="No rotas yet" />
        )}
      </Group>

      <Group header="Activity">
        {activity.loading ? (
          <PhoneLoading rows={3} />
        ) : activity.items.length ? (
          activity.items.map((e) => <ActivityItem key={e.id} entry={e} showBusiness={false} />)
        ) : (
          <Row title="Nothing yet" />
        )}
        {activity.more && <Row title={activity.loadingMore ? "Loading…" : "Show older"} tone="accent" onClick={activity.loadMore} disabled={activity.loadingMore} chevron={false} />}
      </Group>

      <ActionRows items={menu} />
    </PhonePage>
  );
}

// --- People ---

const ROLE_FILTERS = [
  { id: "", label: "Everyone" },
  { id: "OWNER", label: "Owners" },
  { id: "MANAGER", label: `${term.Store} managers` },
  { id: "ASSISTANT", label: "Assistants" },
  { id: "EMPLOYEE", label: "Employees" },
];

export function PhoneAdminPeople() {
  const { data: users, isLoading } = useUsers();
  const { data: businesses } = useBusinesses();
  const { data: lastUsed } = useAdminLastUsed();
  const [business, setBusiness] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  // Ticking people, to message or change several at once
  const [selecting, setSelecting] = useState(false);
  const [more, setMore] = useState(false);

  const businessName = (id: string | null) => businesses?.find((b) => b.id === id)?.name ?? "—";
  const everyone = (users ?? []).filter((u) => u.role !== "SYSTEM_ADMIN");
  const bulk = useBulkActions(everyone);
  const stopSelecting = () => {
    setSelecting(false);
    bulk.clear();
  };
  // The same filters as on desktop
  const people = everyone
    .filter((u) => !business || !businesses?.some((b) => b.id === business) || u.businessId === business)
    .filter((u) => !role || (role === "ASSISTANT" ? u.role === "EMPLOYEE" && u.isAssistantManager : u.role === role))
    .filter((u) => !status || (status === "quiet" ? isQuiet(u, lastUsed) : status === "active" ? u.active : !u.active))
    .filter((u) => `${u.firstName} ${u.lastName} ${u.email} ${u.phone ?? ""}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <PhonePage
      title="People"
      subtitle={selecting ? (bulk.picked.length ? `${bulk.picked.length} picked` : "Tap people to pick them") : users ? `${people.length} of ${everyone.length}` : undefined}
      right={people.length > 0 && <BarButton onClick={() => (selecting ? stopSelecting() : setSelecting(true))} strong={selecting}>{selecting ? "Done" : "Select"}</BarButton>}
      bottom={
        selecting && (
          <BigButton tone="iris" disabled={!bulk.picked.length} loading={bulk.busy} onClick={() => setMore(true)}>
            {bulk.picked.length ? `Actions for ${bulk.picked.length} ${bulk.picked.length === 1 ? "person" : "people"}` : "Pick some people"}
          </BigButton>
        )
      }
      header={
        <div className="flex flex-col gap-3">
          <SearchField value={search} onChange={setSearch} placeholder="Name, email or phone" label="Search people" />
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]">
            {ROLE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={role === f.id}
                onClick={() => setRole(f.id)}
                className={clsx("flex h-8 flex-shrink-0 items-center rounded-full px-3.5 text-[14px] font-medium transition-colors", role === f.id ? "bg-ink text-white" : "bg-white text-fg-2")}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <Group>
        {businesses && businesses.length > 1 && (
          <SelectRow label="Business" value={business} onChange={setBusiness} options={[{ value: "", label: "All businesses" }, ...businesses.map((b) => ({ value: b.id, label: b.name }))]} />
        )}
        <SelectRow
          label="Show"
          value={status}
          onChange={setStatus}
          options={[
            { value: "", label: "Everyone" },
            { value: "active", label: "Active" },
            { value: "quiet", label: "Not used in 2 weeks" },
            { value: "deactivated", label: "Deactivated" },
          ]}
        />
        {selecting && people.length > 0 && <Row title={people.every((p) => bulk.has(p.id)) ? "Pick no one" : `Pick all ${people.length}`} tone="accent" onClick={() => bulk.toggleAll(people)} chevron={false} />}
      </Group>
      {isLoading ? (
        <PhoneLoading rows={6} />
      ) : !people.length ? (
        <PhoneEmpty icon={Users} title="No people found" />
      ) : (
        <Group>
          {people.map((u) => (
            <Row
              key={u.id}
              to={selecting ? undefined : `/admin/people/${u.id}`}
              state={{ backLabel: "People" } satisfies BackState}
              onClick={selecting ? () => bulk.toggle(u.id) : undefined}
              label={selecting ? `${bulk.has(u.id) ? "Unpick" : "Pick"} ${u.firstName} ${u.lastName}` : undefined}
              leading={
                <>
                  {selecting && (
                    <span className={clsx("flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-[1.5px]", bulk.has(u.id) ? "border-iris bg-iris text-white" : "border-line-strong")}>
                      {bulk.has(u.id) && <Check className="h-4 w-4" strokeWidth={3} />}
                    </span>
                  )}
                  <PersonLeading p={u} />
                </>
              }
              title={`${u.firstName} ${u.lastName}`}
              subtitle={[businessName(u.businessId), u.location?.name, lastUsed && (lastUsed[u.id] ? `used ${dayWords(lastUsed[u.id])}` : "not used yet")].filter(Boolean).join(" · ")}
              value={rolePill(u)}
            />
          ))}
        </Group>
      )}
      <ActionSheet open={more} onClose={() => setMore(false)} title={`${bulk.picked.length} ${bulk.picked.length === 1 ? "person" : "people"}`} items={bulk.items} />
      {bulk.dialogs}
    </PhonePage>
  );
}

// --- One person ---

const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const HOLIDAY_TEXT: Record<string, string> = { APPROVED: "Approved", PENDING: "Waiting", REJECTED: "Declined" };

export function PhoneAdminPersonLoading({ missing }: { missing?: boolean }) {
  return (
    <PhonePage title="Person" large={false} back={{ to: "/admin/people", label: "People" }}>
      {missing ? (
        <PhoneEmpty icon={Users} title="Not found">
          This person doesn't exist any more.
        </PhoneEmpty>
      ) : (
        <PhoneLoading rows={4} />
      )}
    </PhonePage>
  );
}

export function PhoneAdminPerson({
  p,
  items,
  onSignInAs,
  signingIn,
  onReset,
  onEndSession,
}: {
  p: AdminPerson;
  items: MenuItem[];
  onSignInAs: () => void;
  signingIn: boolean;
  onReset: () => void;
  onEndSession: (id: string) => void;
}) {
  const backLabel = useBackLabel(p.business?.name ?? "People");
  const back = { to: p.business ? `/admin/businesses/${p.business.id}` : "/admin/people", label: backLabel };
  const tel = p.phone?.replace(/\s/g, "");
  const canSignIn = p.active && p.role !== "SYSTEM_ADMIN";
  // Sign in as, and Reset password, have their own buttons at the top
  const rest = items.filter((i) => i.label !== "Sign in as them" && i.label !== "Reset password");
  return (
    <PhonePage
      title={`${p.firstName} ${p.lastName}`}
      back={back}
      hero={
      <div className="flex flex-col items-center pb-5 text-center">
        <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} size="lg" className={clsx("!h-20 !w-20 text-2xl", !p.active && "opacity-50")} />
        <h1 className="mt-3 text-[24px] font-bold leading-7 tracking-[-0.01em]">
          {p.firstName} {p.lastName}
        </h1>
        <p className="mt-0.5 text-[15px] text-fg-3">{[roleText(p), p.business?.name, p.location?.name].filter(Boolean).join(" · ")}</p>
        <p className="text-[13px] text-fg-3">{p.lastActiveAt ? `Last used Rota ${whenText(p.lastActiveAt)}` : "Not signed in anywhere"}</p>
        {!p.active && (
          <span className="mt-2">
            <Pill tone="bad">Deactivated</Pill>
          </span>
        )}
      </div>
      }
    >
      <div className="mb-6 flex gap-2">
        {canSignIn && (
          <button type="button" className={actionCls} onClick={onSignInAs} disabled={signingIn}>
            <LogIn className="h-5 w-5" /> Sign in as
          </button>
        )}
        <button type="button" className={actionCls} onClick={onReset}>
          <KeyRound className="h-5 w-5" /> Password
        </button>
        {tel ? (
          <a href={`tel:${tel}`} className={actionCls}>
            <Phone className="h-5 w-5" /> Call
          </a>
        ) : (
          <button type="button" className={actionCls} disabled aria-label="No phone number">
            <Phone className="h-5 w-5" /> Call
          </button>
        )}
        <a href={`mailto:${p.email}`} className={actionCls}>
          <Mail className="h-5 w-5" /> Email
        </a>
      </div>

      <Group header="Details">
        <Row title="Email" value={<span className="block max-w-[14rem] truncate">{p.email}</span>} />
        <Row title="Phone" value={p.phone || "Not shared"} />
        {p.business ? (
          <Row title="Business" value={p.business.name} to={`/admin/businesses/${p.business.id}`} state={{ backLabel: p.firstName } satisfies BackState} />
        ) : (
          <Row title="Business" value="—" />
        )}
        <Row title={`Home ${term.store}`} value={p.location?.name ?? "None"} />
        {p.workStores.length > 0 && <Row title="Also works at" value={p.workStores.map((w) => w.location.name).join(", ")} />}
        {p.storeAccess.length > 0 && <Row title="Manages too" value={p.storeAccess.map((a) => `${a.location.name}${a.canEdit ? "" : " (view only)"}`).join(", ")} />}
        {p.category && (
          <Row
            title="Main role"
            value={
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.category.color }} /> {p.category.name}
              </span>
            }
          />
        )}
        <Row title="Joined" value={new Date(p.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} />
        <Row
          title="Phone alerts"
          subtitle={p.mutedAlerts.length ? `Muted: ${p.mutedAlerts.map((m) => m.toLowerCase()).join(", ")}` : undefined}
          value={p.phones ? `On, ${p.phones} ${p.phones === 1 ? "device" : "devices"}` : "Off"}
        />
        <Row title="Calendar feed" value={p.hasCalendarFeed ? "On" : "Off"} />
      </Group>

      <Group header="Signed in on" footer={p.sessions.length ? "Swipe left, or tap, to sign them out on that device. It goes back to the sign-in page." : undefined}>
        {p.sessions.length ? (
          p.sessions.map((s, i) => (
            <SwipeRow key={s.id} trailing={{ label: "Sign out", tone: "bad", onAction: () => onEndSession(s.id) }}>
              <Row
                title={`Sign-in ${i + 1}`}
                subtitle={`Signed in ${whenText(s.signedInAt)}${s.lastUsedAt ? ` · last used ${whenText(s.lastUsedAt)}` : ""}`}
                onClick={() => onEndSession(s.id)}
                chevron={false}
              />
            </SwipeRow>
          ))
        ) : (
          <Row title="Not signed in anywhere" />
        )}
      </Group>

      <Group header="Upcoming shifts">
        {p.upcomingShifts.length ? (
          p.upcomingShifts.map((s) => (
            <Row
              key={s.id}
              icon={CalendarDays}
              title={dayText(s.date)}
              subtitle={[`${s.startTime}–${s.endTime}`, s.location ?? s.rota.location?.name].filter(Boolean).join(" · ")}
              value={s.rota.status === "DRAFT" ? <Pill tone="warn">Draft</Pill> : undefined}
            />
          ))
        ) : (
          <Row title="No shifts coming up" />
        )}
      </Group>

      <Group header="Holidays">
        {p.holidays.length ? (
          p.holidays.map((h) => (
            <Row
              key={h.id}
              icon={Sun}
              title={dayText(h.date)}
              subtitle={h.reason ?? undefined}
              value={<Pill tone={h.status === "APPROVED" ? "ok" : h.status === "PENDING" ? "warn" : "gray"}>{HOLIDAY_TEXT[h.status] ?? h.status.toLowerCase()}</Pill>}
            />
          ))
        ) : (
          <Row title="No holiday requests" />
        )}
      </Group>

      <Group header="What they've done">
        {p.activity.length ? p.activity.slice(0, 5).map((e) => <ActivityItem key={e.id} entry={e} showBusiness={false} />) : <Row title="Nothing recorded yet" />}
        <Row title="See all" to={`/admin/activity?person=${p.id}`} tone="accent" />
      </Group>

      <ActionRows items={rest} />
    </PhonePage>
  );
}

// --- Activity ---

export function PhoneAdminActivity() {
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
  const filtered = !!(businessId || userId || action);

  return (
    <PhonePage title="Activity" subtitle="Everything anyone has done, in every business">
      <Group>
        <SelectRow label="Business" value={businessId} onChange={(v) => set("business", v)} options={[{ value: "", label: "All businesses" }, ...(businesses ?? []).map((b) => ({ value: b.id, label: b.name }))]} />
        <SelectRow
          label="Person"
          value={userId}
          onChange={(v) => set("person", v)}
          options={[{ value: "", label: "Everyone" }, ...people.map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName}${u.role === "SYSTEM_ADMIN" ? " (admin)" : ""}` }))]}
        />
        <SelectRow
          label="What happened"
          value={action}
          onChange={(v) => set("action", v)}
          options={[{ value: "", label: "Anything" }, ...(actions ?? []).map((a) => ({ value: a, label: ACTION_NAMES[a] ?? a.toLowerCase().replace(/_/g, " ") }))]}
        />
        {filtered && <Row title="Clear filters" tone="accent" onClick={() => setParams({}, { replace: true })} chevron={false} />}
      </Group>
      {activity.isLoading ? (
        <PhoneLoading rows={6} />
      ) : !items.length ? (
        <PhoneEmpty icon={CalendarDays} title="Nothing matches" />
      ) : (
        days.map((d) => (
          <Group key={d.day} header={d.day}>
            {d.items.map((e) => (
              <ActivityItem key={e.id} entry={e} showBusiness={!businessId} />
            ))}
          </Group>
        ))
      )}
      {activity.hasNextPage && (
        <BigButton tone="plain" onClick={() => activity.fetchNextPage()} loading={activity.isFetchingNextPage}>
          Show older
        </BigButton>
      )}
    </PhonePage>
  );
}

// --- Announcements ---

export function PhoneAdminAnnounce({ a }: { a: Announcement }) {
  return (
    <PhonePage
      title="Announcements"
      subtitle={`Message everyone, a business, ${term.aStore} or just its managers`}
      bottom={
        <BigButton tone="iris" onClick={a.send} disabled={!a.ready} loading={a.sending}>
          {a.roles.length === 0 ? "Pick who it's for" : `Send to ${a.count} ${a.count === 1 ? "person" : "people"}`}
        </BigButton>
      }
    >
      <Group header="Who it's for" footer={a.roles.length ? `Goes to ${a.count} ${a.count === 1 ? "person" : "people"}: ${a.who}` : "Pick at least one group"}>
        <SelectRow
          label="Business"
          value={a.businessId}
          onChange={a.setBusiness}
          options={[{ value: "", label: "Every business" }, ...(a.businesses ?? []).map((b) => ({ value: b.id, label: b.name }))]}
        />
        {a.businessId && a.stores.length > 0 && (
          <SelectRow label={term.Store} value={a.locationId} onChange={a.setLocationId} options={[{ value: "", label: `Every ${term.store}` }, ...a.stores.map((s) => ({ value: s.id, label: s.name }))]} />
        )}
        {ROLES.map((r) => (
          <Switch size="lg" key={r.value} className="px-4 py-3.5" label={r.label} checked={a.roles.includes(r.value)} onChange={(on) => a.toggleRole(r.value, on)} />
        ))}
      </Group>

      <Group header="Message" footer={`${a.body.length}/500`}>
        <input
          aria-label="Title"
          maxLength={80}
          value={a.title}
          onChange={(e) => a.setTitle(e.target.value)}
          placeholder="Title, e.g. New feature: see who's on"
          className="block min-h-[50px] w-full bg-transparent px-4 text-[16px] font-medium outline-none placeholder:font-normal placeholder:text-fg-3"
        />
        <textarea
          aria-label="Message"
          value={a.body}
          maxLength={500}
          rows={5}
          onChange={(e) => a.setBody(e.target.value)}
          placeholder="What do people need to know?"
          className="block w-full resize-none bg-transparent px-4 py-3 text-[16px] outline-none placeholder:text-fg-3"
        />
      </Group>

      <Group header="Sent before">
        {a.historyLoading ? (
          <PhoneLoading rows={2} />
        ) : a.past.length ? (
          a.past.map((e) => {
            const d = (e.details ?? {}) as { title?: string; body?: string; count?: number; announcementId?: string };
            return (
              <div key={e.id} className="px-4 py-3">
                <p className="text-[15px] font-semibold">{d.title}</p>
                {d.body && <p className="mt-0.5 whitespace-pre-line text-[14px] text-fg-2">{d.body}</p>}
                <p className="mt-1 text-[12px] text-fg-3">
                  {formatActivityDate(e.createdAt)} {formatActivityTime(e.createdAt)} · {readText(d, a.reads)} · by {e.user.firstName} {e.user.lastName}
                </p>
              </div>
            );
          })
        ) : (
          <Row title="No announcements yet" />
        )}
      </Group>
    </PhonePage>
  );
}

// --- System ---

export function PhoneAdminSystem() {
  const { data: s, isLoading, isError, dataUpdatedAt } = useAdminSystem();
  const { clear } = useHousekeeping();
  const ok = (text: ReactNode) => <Pill tone="ok">{text}</Pill>;
  return (
    <PhonePage title="System" subtitle={dataUpdatedAt ? `Checked ${new Date(dataUpdatedAt).toLocaleTimeString("en-GB")} · every 30 seconds` : undefined}>
      {isLoading ? (
        <PhoneLoading rows={6} />
      ) : isError || !s ? (
        <Group>
          <Row title={<span className="font-medium text-bad">The server didn't answer</span>} subtitle="It may be restarting or down." />
        </Group>
      ) : (
        <>
          <Group header="Health">
            <Row title="Server" value={ok("Running")} />
            <Row title="Database" value={s.dbMs < 200 ? ok(`${s.dbMs} ms`) : <Pill tone="warn">{s.dbMs} ms</Pill>} />
            <Row title="Phone alerts" value={s.pushConfigured ? ok("Set up") : <Pill tone="bad">Not set up</Pill>} />
            <Row title="Running for" value={uptimeText(s.uptimeSeconds)} />
            <Row title="Memory" value={`${s.memoryMb} MB`} />
            <Row title="Server time" value={new Date(s.serverTime).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "medium" })} />
          </Group>
          <Group header="Version">
            {s.commit ? (
              <a href={`https://github.com/Shawarm0/rota-app/commit/${s.commit}`} target="_blank" rel="noreferrer" className="flex min-h-[50px] items-center gap-3 px-4 py-2.5 active:bg-line-soft">
                <span className="flex-1 text-[16px]">Live version</span>
                <span className="font-mono text-[15px] text-iris">{s.commit.slice(0, 7)}</span>
              </a>
            ) : (
              <Row title="Live version" value="Unknown" />
            )}
            {s.commitMessage && <Row title="Last change" subtitle={s.commitMessage.split("\n")[0]} />}
            <Row title="Environment" value={s.environment} />
            <Row title="Node" value={s.node} />
          </Group>
          <Group header="What's stored">
            <Row title="Businesses" subtitle={`${s.counts.stores} ${term.stores}`} value={s.counts.businesses} />
            <Row title="People" value={s.counts.people} />
            <Row title="Rotas" subtitle={`${s.counts.shifts.toLocaleString()} shifts`} value={s.counts.rotas} />
            <Row title="Holiday requests" value={s.counts.holidays} />
            <Row title="Notifications" subtitle={`${s.counts.unread.toLocaleString()} unread`} value={s.counts.notifications.toLocaleString()} />
            <Row title="Activity entries" value={s.counts.activityEntries.toLocaleString()} />
            <Row title="Signed in" subtitle={`${s.counts.expiredSessions} run out`} value={s.counts.sessions} />
            <Row title="Templates" subtitle={`${s.counts.categories} roles · ${s.counts.phones} phones`} value={s.counts.templates} />
          </Group>
          <Group header="Housekeeping">
            <Row
              icon={Eraser}
              title="Clear old sign-ins"
              subtitle={`${s.counts.expiredSessions} that have run out. No one is signed out.`}
              tone="accent"
              onClick={() => clear("sessions")}
              disabled={!s.counts.expiredSessions}
              chevron={false}
            />
            <Row icon={Eraser} title="Clear old notifications" subtitle="Read notifications more than 90 days old." tone="accent" onClick={() => clear("notifications")} chevron={false} />
          </Group>
        </>
      )}
    </PhonePage>
  );
}
