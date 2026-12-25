import { useEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { TopBar } from "../../components/layout/TopBar";
import { StorePicker } from "../../components/layout/StorePicker";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Menu } from "../../components/ui/Menu";
import { Popover } from "../../components/ui/Popover";
import { CardSkeleton } from "../../components/ui/Skeleton";
import { ColourSwatches } from "../../components/roles/ColourSwatches";
import { DayNumbers, usual } from "../../components/roles/DayNumbers";
import { PeopleEachDay } from "../../components/roles/PeopleEachDay";
import { tintSolid } from "../../components/calendar/calendarUtils";
import { useCreateRole, useDeleteRole, useSetNeeds, useSetPersonRoles, useUpdateRole } from "../../hooks/useRoles";
import { useRoleBoard } from "../../hooks/useRoleBoard";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { confirmDeleteRole } from "../../components/roles/confirmDeleteRole";
import { canDo, freeColour, needsAt } from "../../lib/roles";
import { term } from "../../lib/terms";
import { PhoneRoles } from "../../phone/Roles";
import type { JobRole, User } from "../../types";

// The role board: a column for each role, with people dragged between them. Roles are optional, and so
// are their daily numbers; without them a role just colours people's shifts.
function RolesPageDesktop() {
  const { allowed, loading, roles, people, store, canSetNumbers, canMove } = useRoleBoard();
  const setPersonRoles = useSetPersonRoles();
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);

  if (!allowed) {
    return (
      <>
        <TopBar title="Roles" />
        <p className="px-8 text-sm text-fg-3">Only owners and managers can change roles.</p>
      </>
    );
  }

  const known = new Set(roles.map((r) => r.id));
  const mainOf = (p: User) => (p.categoryId && known.has(p.categoryId) ? p.categoryId : null);
  const alsoOf = (p: User) => (p.alsoRoles ?? []).map((a) => a.categoryId);
  const setMain = (p: User, main: string | null) => {
    if (mainOf(p) === main) return;
    setPersonRoles.mutate({ person: p, main, also: alsoOf(p).filter((id) => id !== main) });
  };
  const drop = (roleId: string | null) => {
    const p = people.find((x) => x.id === dragged);
    setDragged(null);
    if (p) setMain(p, roleId);
  };

  const cards = (roleId: string | null) =>
    people
      .filter((p) => mainOf(p) === roleId)
      .map((p) => (
        <PersonCard
          key={p.id}
          person={p}
          roles={roles}
          main={roleId}
          movable={canMove(p)}
          open={openId === p.id}
          dragging={dragged === p.id}
          onOpen={() => setOpenId(openId === p.id ? null : p.id)}
          onDrag={(on) => setDragged(on ? p.id : null)}
          onMain={(id) => setMain(p, id)}
          onAlso={(also) => setPersonRoles.mutate({ person: p, main: mainOf(p), also })}
        />
      ));
  const without = people.filter((p) => !mainOf(p)).length;

  return (
    <>
      <TopBar title="Roles" subtitle="Colour the rota by what people do. Nobody has to have one." />
      <div className="flex max-w-[1600px] flex-col gap-5 px-8 pb-10">
        <StorePicker screen="roles" className="self-start" />
        {loading ? (
          <CardSkeleton rows={6} />
        ) : (
          <div className="grid items-start gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(204px,1fr))]">
            <Column dropping={!!dragged} onDrop={() => drop(null)} plain>
              <div className="flex h-8 items-center gap-2">
                <h2 className="flex-1 text-[15px] font-semibold">No role</h2>
                <span className="tnum text-[13px] text-fg-3">{without}</span>
              </div>
              <p className="text-[13px] leading-[18px] text-fg-3">
                {!without ? "Everyone has a role. Drag someone here to take theirs away." : roles.length ? "That's fine: their shifts are grey. Drag anyone to a role, or click them to choose." : "Add your first role, then drag people into it."}
              </p>
              {cards(null)}
            </Column>
            {roles.map((r) => (
              <RoleColumn key={r.id} role={r} people={people} storeId={store?.id} canSetNumbers={canSetNumbers} dropping={!!dragged} onDrop={() => drop(r.id)}>
                {cards(r.id)}
              </RoleColumn>
            ))}
            <NewRole roles={roles} />
          </div>
        )}
        {!loading && store && canSetNumbers ? (
          <PeopleEachDay key={store.id} store={store} />
        ) : (
          !loading && !store && <p className="text-[13px] text-fg-3">To set how many people each day needs, pick {term.aStore} above.</p>
        )}
      </div>
    </>
  );
}

function Column({ children, onDrop, dropping, plain }: { children: ReactNode; onDrop: () => void; dropping: boolean; plain?: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <section
      onDragOver={(e) => {
        if (!dropping) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDrop();
      }}
      className={clsx(
        "flex min-h-[260px] flex-col gap-2.5 rounded-card border p-3.5 transition-shadow",
        plain ? "border-dashed border-line-strong" : "border-line bg-white shadow-card",
        over && "ring-2 ring-iris",
      )}
    >
      {children}
    </section>
  );
}

function RoleColumn({
  role,
  people,
  storeId,
  canSetNumbers,
  dropping,
  onDrop,
  children,
}: {
  role: JobRole;
  people: User[];
  storeId?: string;
  canSetNumbers: boolean;
  dropping: boolean;
  onDrop: () => void;
  children: ReactNode;
}) {
  const update = useUpdateRole();
  const remove = useDeleteRole();
  const setNeeds = useSetNeeds();
  const [name, setName] = useState(role.name);
  const [picking, setPicking] = useState(false);
  const dot = useRef<HTMLButtonElement>(null);
  useEffect(() => setName(role.name), [role.name]);
  const days = needsAt(role, storeId);
  const able = people.filter((p) => canDo(p, role.id)).length;
  const most = days ? Math.max(...days) : 0;
  const change = (next: number[] | null) => storeId && setNeeds(role.id, storeId, next);
  const saveName = () => {
    const next = name.trim();
    if (next && next !== role.name) update.mutate({ id: role.id, data: { name: next } });
    else setName(role.name);
  };
  const step = "flex h-7 w-7 items-center justify-center rounded-lg border border-line-strong bg-white text-fg hover:bg-line-soft";

  return (
    <Column dropping={dropping} onDrop={onDrop}>
      <div className="flex h-8 items-center gap-1">
        <button ref={dot} type="button" onClick={() => setPicking((v) => !v)} aria-label={`Change ${role.name}'s colour`} aria-expanded={picking} title="Change colour" className="-ml-1.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg hover:bg-line-soft">
          <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: role.color }} />
        </button>
        <Popover open={picking} onClose={() => setPicking(false)} anchorRef={dot} label="Role colour">
          <div className="p-3">
            <ColourSwatches
              value={role.color}
              onChange={(color) => {
                update.mutate({ id: role.id, data: { color } });
                setPicking(false);
              }}
            />
          </div>
        </Popover>
        <input
          aria-label="Role name"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setName(role.name);
          }}
          className="h-7 min-w-0 flex-1 truncate rounded-md bg-transparent px-1 text-[15px] font-semibold text-fg outline-none hover:bg-line-soft focus:bg-white focus:ring-2 focus:ring-iris-tint"
        />
        <Menu
          label={`${role.name} options`}
          items={[
            { label: "Remove daily numbers", icon: X, onSelect: () => change(null), hidden: !days || !canSetNumbers },
            { label: "Delete role", icon: Trash2, danger: true, onSelect: async () => (await confirmDeleteRole(role)) && remove.mutate(role) },
          ]}
        />
      </div>

      {days ? (
        <div className="flex flex-col gap-2 rounded-[10px] bg-canvas p-2.5">
          <div className="flex items-center justify-between pl-0.5">
            <span className="text-[13px] text-fg-2">Each day</span>
            {canSetNumbers && (
              <span className="flex items-center gap-1">
                <button type="button" aria-label={`One fewer ${role.name} every day`} className={step} onClick={() => change(days.some((n) => n > 1) ? days.map((n) => Math.max(0, n - 1)) : null)}>
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="tnum w-6 text-center text-[15px] font-semibold">{usual(days)}</span>
                <button type="button" aria-label={`One more ${role.name} every day`} className={step} onClick={() => change(days.map((n) => Math.min(99, n + 1)))}>
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>
          <DayNumbers days={days} color={role.color} what={`${role.name} needed`} disabled={!canSetNumbers} onChange={change} />
          {able < most && <p className="px-0.5 text-[12.5px] leading-[17px] text-warn-ink">{able ? `Only ${able} ${able === 1 ? "person" : "people"} can do this.` : "Nobody can do this yet."}</p>}
        </div>
      ) : (
        canSetNumbers && (
          <button type="button" onClick={() => change([1, 1, 1, 1, 1, 1, 1])} className="-mx-1 self-start rounded-lg px-1 py-0.5 text-[13px] font-medium text-iris hover:bg-iris-soft">
            Set how many each day needs
          </button>
        )
      )}
      {children}
    </Column>
  );
}

function PersonCard({
  person,
  roles,
  main,
  movable,
  open,
  dragging,
  onOpen,
  onDrag,
  onMain,
  onAlso,
}: {
  person: User;
  roles: JobRole[];
  main: string | null;
  movable: boolean;
  open: boolean;
  dragging: boolean;
  onOpen: () => void;
  onDrag: (on: boolean) => void;
  onMain: (id: string | null) => void;
  onAlso: (ids: string[]) => void;
}) {
  const also = roles.filter((r) => r.id !== main && person.alsoRoles?.some((a) => a.categoryId === r.id));
  const chip = (r: { id: string | null; name: string; color?: string }, on: boolean, pick: () => void) => (
    <button
      key={r.id ?? "none"}
      type="button"
      aria-pressed={on}
      onClick={pick}
      className={clsx("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-medium", on ? "text-fg" : "border-line-strong bg-white text-fg-2 hover:bg-line-soft", on && !r.color && "border-ink bg-line-soft")}
      style={on && r.color ? { backgroundColor: tintSolid(r.color, 0.16), borderColor: r.color } : undefined}
    >
      {r.color && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.color }} />}
      {r.name}
    </button>
  );
  return (
    <div className={clsx("rounded-[10px] border bg-white transition-opacity", open ? "border-iris" : "border-line", dragging && "opacity-40")}>
      <button
        type="button"
        draggable={movable}
        disabled={!movable}
        aria-expanded={open}
        onClick={onOpen}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          // Firefox only starts a drag that carries something
          e.dataTransfer.setData("text/plain", person.id);
          onDrag(true);
        }}
        onDragEnd={() => onDrag(false)}
        title={movable ? undefined : `Their home ${term.store}'s manager looks after their role`}
        className={clsx("flex min-h-[48px] w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left", movable ? "cursor-grab hover:bg-canvas active:cursor-grabbing" : "cursor-default opacity-60")}
      >
        {/* Neutral initials: colour here means the role */}
        <Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} className="!bg-line-soft !text-fg-2" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {person.firstName} {person.lastName}
          </span>
          {also.length > 0 && <span className="block truncate text-xs text-fg-3">Also {also.map((r) => r.name).join(", ")}</span>}
        </span>
      </button>
      {open && movable && (
        <div className="flex flex-col gap-2.5 border-t border-line-soft px-2.5 pb-3 pt-2.5">
          {roles.length === 0 && <p className="text-[13px] text-fg-3">Add a role first.</p>}
          {roles.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs text-fg-3">Main role</p>
              <div className="flex flex-wrap gap-1.5">
                {roles.map((r) => chip(r, r.id === main, () => onMain(r.id)))}
                {chip({ id: null, name: "None" }, main === null, () => onMain(null))}
              </div>
            </div>
          )}
          {main && roles.length > 1 && (
            <div>
              <p className="mb-1.5 text-xs text-fg-3">Can also do</p>
              <div className="flex flex-wrap gap-1.5">
                {roles
                  .filter((r) => r.id !== main)
                  .map((r) => {
                    const on = also.some((a) => a.id === r.id);
                    return chip(r, on, () => onAlso(on ? also.filter((a) => a.id !== r.id).map((a) => a.id) : [...also.map((a) => a.id), r.id]));
                  })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NewRole({ roles }: { roles: JobRole[] }) {
  const create = useCreateRole();
  const [name, setName] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) create.mutate({ name: name.trim(), color: freeColour(roles) }, { onSuccess: () => setName("") });
      }}
      className="flex flex-col gap-2.5 rounded-card border border-dashed border-line-strong p-3.5"
    >
      <Input id="new-role" label="New role" placeholder="e.g. Keyholder" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" variant="secondary" disabled={!name.trim()} loading={create.isPending}>
        <Plus className="h-4 w-4" /> Add role
      </Button>
    </form>
  );
}

export function RolesPage() {
  return useIsDesktop() ? <RolesPageDesktop /> : <PhoneRoles />;
}
