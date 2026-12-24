import { useState } from "react";
import { useParams } from "react-router-dom";
import { Check, Minus, Plus, Tags, Trash2 } from "lucide-react";
import clsx from "clsx";
import { BarButton, FieldRow, Group, PhoneEmpty, PhoneLoading, PhonePage, Row } from "./ui";
import { PhoneSheet } from "./PhoneSheet";
import { useGoBack } from "./nav";
import { Avatar } from "../components/ui/Avatar";
import { StorePicker } from "../components/layout/StorePicker";
import { ColourSwatches } from "../components/roles/ColourSwatches";
import { PeopleEachDay } from "../components/roles/PeopleEachDay";
import { confirmDeleteRole } from "../components/roles/confirmDeleteRole";
import { useCreateRole, useDeleteRole, useSetNeeds, useSetPersonRoles, useUpdateRole } from "../hooks/useRoles";
import { useRoleBoard } from "../hooks/useRoleBoard";
import { canDo, freeColour, isMain, needsAt, needsLabel } from "../lib/roles";
import { term } from "../lib/terms";
import type { User } from "../types";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

// A role's name and colour, for a new one or changing one
function RoleSheet({ open, onClose, title, initial, saving, onSave }: { open: boolean; onClose: () => void; title: string; initial: { name: string; color: string }; saving: boolean; onSave: (v: { name: string; color: string }) => void }) {
  return open ? <RoleSheetForm onClose={onClose} title={title} initial={initial} saving={saving} onSave={onSave} /> : null;
}

function RoleSheetForm({ onClose, title, initial, saving, onSave }: { onClose: () => void; title: string; initial: { name: string; color: string }; saving: boolean; onSave: (v: { name: string; color: string }) => void }) {
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  return (
    <PhoneSheet
      open
      onClose={onClose}
      title={title}
      dirty={name !== initial.name || color !== initial.color}
      right={
        <BarButton strong disabled={!name.trim() || saving} onClick={() => onSave({ name: name.trim(), color })}>
          Save
        </BarButton>
      }
    >
      <div className="pt-2">
        <Group>
          <FieldRow label="Name" value={name} onChange={setName} placeholder="e.g. Keyholder" maxLength={40} autoFocus={!initial.name} />
        </Group>
        <Group header="Colour">
          <div className="px-4 py-3.5">
            <ColourSwatches large value={color} onChange={setColor} />
          </div>
        </Group>
      </div>
    </PhoneSheet>
  );
}

// The roles as a list, each opening its own page
export function PhoneRoles() {
  const { allowed, loading, roles, people: team, store, canSetNumbers } = useRoleBoard();
  const create = useCreateRole();
  const [adding, setAdding] = useState(false);
  if (!allowed) {
    return (
      <PhonePage title="Roles">
        <p className="px-1 text-[15px] text-fg-3">Only owners and managers can change roles.</p>
      </PhonePage>
    );
  }
  const without = team.filter((p) => !roles.some((r) => isMain(p, r.id))).length;
  return (
    <PhonePage
      title="Roles"
      subtitle="Colour the rota by what people do"
      header={<StorePicker screen="roles" className="self-start" />}
      right={
        <BarButton label="Add a role" onClick={() => setAdding(true)}>
          <Plus />
        </BarButton>
      }
    >
      {loading ? (
        <PhoneLoading rows={3} />
      ) : !roles.length ? (
        <PhoneEmpty icon={Tags} title="No roles yet">
          Tap + to add one, like Kitchen or Till. They're optional.
        </PhoneEmpty>
      ) : (
        <Group footer={without ? `${people(without)} ${without === 1 ? "has" : "have"} no role, which is fine: their shifts are grey.` : undefined}>
          {roles.map((r) => {
            const days = needsAt(r, store?.id);
            return (
              <Row
                key={r.id}
                to={`/manager/roles/${r.id}`}
                leading={<span className="h-3.5 w-3.5 flex-shrink-0 rounded-full" style={{ backgroundColor: r.color }} />}
                title={r.name}
                subtitle={people(team.filter((p) => canDo(p, r.id)).length)}
                value={days ? needsLabel(days) : undefined}
              />
            );
          })}
        </Group>
      )}
      {!loading && store && canSetNumbers && (
        <Group header={`People each day at ${store.name}`} footer="In total, whatever their role. Days below it show in red on the rota. Leave at 0 for no target.">
          <div className="p-3">
            <PeopleEachDay key={store.id} store={store} bare />
          </div>
        </Group>
      )}
      <RoleSheet
        open={adding}
        onClose={() => setAdding(false)}
        title="New role"
        initial={{ name: "", color: freeColour(roles) }}
        saving={create.isPending}
        onSave={(v) => create.mutate(v, { onSuccess: () => setAdding(false) })}
      />
    </PhonePage>
  );
}

// One role: how many each day needs (if they want that), and who does it
export function PhoneRole() {
  const { id } = useParams();
  const goBack = useGoBack("/manager/roles");
  const { loading, roles, people: team, store, canSetNumbers, canMove } = useRoleBoard();
  const setNeeds = useSetNeeds();
  const setPersonRoles = useSetPersonRoles();
  const update = useUpdateRole();
  const remove = useDeleteRole();
  const [day, setDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [editing, setEditing] = useState(false);
  const back = { to: "/manager/roles", label: "Roles" };
  const role = roles.find((r) => r.id === id);
  if (!role) {
    return (
      <PhonePage title="Role" large={false} back={back}>
        {loading ? (
          <PhoneLoading rows={4} />
        ) : (
          <PhoneEmpty icon={Tags} title="Role not found">
            It may have been deleted.
          </PhoneEmpty>
        )}
      </PhonePage>
    );
  }

  const days = needsAt(role, store?.id);
  const change = (next: number[] | null) => store && setNeeds(role.id, store.id, next);
  const step = (by: number) => {
    if (!days) return;
    const next = days.map((n, i) => (i === day ? Math.min(99, Math.max(0, n + by)) : n));
    change(next.some((n) => n > 0) ? next : null);
  };
  const also = (p: User) => (p.alsoRoles ?? []).map((a) => a.categoryId).filter((x) => x !== role.id);
  // Someone without a role gets it as their main one; anyone else can also do it
  const toggle = (p: User) => {
    const main = p.categoryId ?? null;
    if (isMain(p, role.id)) setPersonRoles.mutate({ person: p, main: null, also: also(p) });
    else if (canDo(p, role.id)) setPersonRoles.mutate({ person: p, main, also: also(p) });
    else setPersonRoles.mutate(main ? { person: p, main, also: [...also(p), role.id] } : { person: p, main: role.id, also: also(p) });
  };
  const stepper = "flex h-11 w-11 items-center justify-center rounded-[12px] bg-line-soft text-fg active:bg-line disabled:opacity-40";

  return (
    <PhonePage title={role.name} large={false} back={back} right={<BarButton onClick={() => setEditing(true)}>Edit</BarButton>}>
      {store &&
        (days ? (
          <Group header={`Needed each day at ${store.name}`}>
            <div className="px-4 pb-4 pt-1.5">
              <div className="flex h-14 items-center justify-between">
                <span className="text-[17px]">{DAYS[day]}</span>
                <span className="flex items-center gap-1.5">
                  <button type="button" aria-label={`One fewer on ${DAYS[day]}`} disabled={!canSetNumbers || !days[day]} onClick={() => step(-1)} className={stepper}>
                    <Minus className="h-5 w-5" />
                  </button>
                  <span className="tnum w-9 text-center text-[20px] font-semibold">{days[day]}</span>
                  <button type="button" aria-label={`One more on ${DAYS[day]}`} disabled={!canSetNumbers} onClick={() => step(1)} className={stepper}>
                    <Plus className="h-5 w-5" />
                  </button>
                </span>
              </div>
              <div className="tnum grid grid-cols-7 gap-1">
                {DAYS.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={i === day}
                    aria-label={`${d}, ${days[i]} needed`}
                    onClick={() => setDay(i)}
                    className={clsx("flex h-[58px] flex-col items-center justify-center rounded-[11px]", i === day ? "bg-ink text-white" : "bg-canvas text-fg")}
                  >
                    <span className="text-[12px] leading-4 opacity-75">{d[0]}</span>
                    <span className="text-[17px] font-semibold leading-[22px]">{days[i]}</span>
                  </button>
                ))}
              </div>
            </div>
            {canSetNumbers && <Row title="Remove daily numbers" tone="accent" center onClick={() => change(null)} />}
          </Group>
        ) : (
          canSetNumbers && (
            <Group footer="Optional. The rota then shows what's still missing. Without it, the role is just a colour.">
              <Row title="Set how many each day needs" tone="accent" onClick={() => change([1, 1, 1, 1, 1, 1, 1])} />
            </Group>
          )
        ))}
      {!store && !loading && <p className="mb-6 px-4 text-[13px] text-fg-3">To set how many each day needs, pick {term.aStore} on the Roles page.</p>}

      <Group header="Who does it" footer="Tap someone to add them or take them off.">
        {loading ? (
          <PhoneLoading rows={4} />
        ) : (
          team.map((p) => {
            const main = isMain(p, role.id);
            const on = canDo(p, role.id);
            const other = roles.find((r) => r.id === p.categoryId);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                disabled={!canMove(p)}
                onClick={() => toggle(p)}
                className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left active:bg-line-soft disabled:opacity-50"
              >
                <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] leading-[21px]">
                    {p.firstName} {p.lastName}
                  </span>
                  <span className="block text-[13px] leading-[18px] text-fg-3">{main ? "Main role" : other ? `Mainly ${other.name}` : "No role"}</span>
                </span>
                {on && <Check className="h-5 w-5 flex-shrink-0 text-iris" strokeWidth={2.6} />}
              </button>
            );
          })
        )}
      </Group>
      <Group>
        <Row
          icon={Trash2}
          title="Delete role"
          tone="danger"
          onClick={async () => {
            if (!(await confirmDeleteRole(role))) return;
            remove.mutate(role, { onSuccess: goBack });
          }}
        />
      </Group>
      <RoleSheet
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit role"
        initial={{ name: role.name, color: role.color }}
        saving={update.isPending}
        onSave={(v) => update.mutate({ id: role.id, data: v }, { onSuccess: () => setEditing(false) })}
      />
    </PhonePage>
  );
}
