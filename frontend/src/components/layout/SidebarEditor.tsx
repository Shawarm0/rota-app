import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, FolderPlus, GripVertical, Pencil, Trash2 } from "lucide-react";
import clsx from "clsx";
import type { LaidOutGroup } from "../../lib/navigation";

type Dragging = { page: string } | { group: string } | null;

// Puts a page in a category at a place in its list (counted without the page itself)
function placePage(groups: LaidOutGroup[], to: string, groupId: string, index: number): LaidOutGroup[] {
  const page = groups.flatMap((g) => g.items).find((i) => i.to === to);
  if (!page) return groups;
  return groups.map((g) => {
    const items = g.items.filter((i) => i.to !== to);
    if (g.id === groupId) items.splice(index, 0, page);
    return { ...g, items };
  });
}

function placeGroup(groups: LaidOutGroup[], id: string, index: number): LaidOutGroup[] {
  const group = groups.find((g) => g.id === id);
  if (!group) return groups;
  const rest = groups.filter((g) => g.id !== id);
  rest.splice(index, 0, group);
  return rest;
}

const shape = (groups: LaidOutGroup[]) => groups.map((g) => `${g.id}:${g.items.map((i) => i.to).join(",")}`).join("|");
const nameOf = (g: LaidOutGroup) => g.label || "No heading";

// Customising the sidebar: drag pages anywhere, make, rename, reorder and delete categories, and hide pages.
// Alt+↑/↓ moves whatever has focus. Changes save as they're made.
export function SidebarEditor({ groups, onChange }: { groups: LaidOutGroup[]; onChange: (groups: LaidOutGroup[]) => void }) {
  const [dragging, setDragging] = useState<Dragging>(null);
  // While dragging, how it would land
  const [preview, setPreview] = useState<LaidOutGroup[] | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const shown = preview ?? groups;
  const page = dragging && "page" in dragging ? dragging.page : null;
  const moving = dragging && "group" in dragging ? dragging.group : null;

  const show = (next: LaidOutGroup[]) => shape(next) !== shape(shown) && setPreview(next);
  const stop = () => {
    setPreview(null);
    setDragging(null);
  };
  const lowerHalf = (e: React.DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2;
  };
  const focus = (key: string) => requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus());

  // Over another page: before or after it. Over a heading: the end of the category above, or the start of its own.
  const overPage = (e: React.DragEvent, g: LaidOutGroup, to: string) => {
    if (!page || page === to) return;
    const rest = g.items.filter((i) => i.to !== page);
    show(placePage(shown, page, g.id, rest.findIndex((i) => i.to === to) + (lowerHalf(e) ? 1 : 0)));
  };
  const overHeading = (e: React.DragEvent, g: LaidOutGroup) => {
    const at = shown.findIndex((x) => x.id === g.id);
    if (page) {
      const above = shown[at - 1];
      if (above && !lowerHalf(e)) show(placePage(shown, page, above.id, above.items.length));
      else show(placePage(shown, page, g.id, 0));
    } else if (moving && moving !== g.id) {
      const rest = shown.filter((x) => x.id !== moving);
      show(placeGroup(shown, moving, rest.findIndex((x) => x.id === g.id) + (lowerHalf(e) ? 1 : 0)));
    }
  };

  const stepPage = (to: string, by: 1 | -1) => {
    const g = groups.findIndex((x) => x.items.some((i) => i.to === to));
    const i = groups[g].items.findIndex((x) => x.to === to);
    const inside = i + by >= 0 && i + by < groups[g].items.length;
    const target = inside ? groups[g] : groups[g + by];
    if (!target) return;
    onChange(placePage(groups, to, target.id, inside ? i + by : by > 0 ? 0 : target.items.length));
    setSaid(`${groups[g].items[i].label} moved ${by > 0 ? "down" : "up"}${inside ? "" : ` to ${nameOf(target)}`}`);
    focus(to);
  };
  const stepGroup = (id: string, by: 1 | -1) => {
    const g = groups.findIndex((x) => x.id === id);
    if (!groups[g + by]) return;
    onChange(placeGroup(groups, id, g + by));
    setSaid(`${nameOf(groups[g])} moved ${by > 0 ? "down" : "up"}`);
    focus(id);
  };
  const arrows = (e: React.KeyboardEvent, step: (by: 1 | -1) => void) => {
    if (e.target !== e.currentTarget || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    step(e.key === "ArrowUp" ? -1 : 1);
  };

  const add = () => {
    const id = `own-${Date.now().toString(36)}`;
    onChange([...groups, { id, label: "New category", items: [] }]);
    setNaming(id);
  };
  // Its pages join the category above (or below, for the first)
  const remove = (id: string) => {
    const at = groups.findIndex((g) => g.id === id);
    const heir = groups[at - 1] ?? groups[at + 1];
    if (!heir) return;
    const pages = groups[at].items;
    onChange(groups.filter((g) => g.id !== id).map((g) => (g.id === heir.id ? { ...g, items: at > 0 ? [...g.items, ...pages] : [...pages, ...g.items] } : g)));
    setSaid(`${nameOf(groups[at])} deleted${pages.length ? `, its pages are in ${nameOf(heir)}` : ""}`);
  };
  const toggle = (to: string) => onChange(groups.map((g) => ({ ...g, items: g.items.map((i) => (i.to === to ? { ...i, hidden: !i.hidden } : i)) })));

  const iconButton = "rounded-md p-1 text-sidebar-label transition-colors hover:bg-ink-3 hover:text-white focus-visible:text-white";

  return (
    <>
      <p className="sr-only" role="status">
        {said}
      </p>
      {/* One flat list (not a list per category), so a page dragged into another category is still the same
          element. If it were rebuilt, a cancelled drag would never be told it had ended. */}
      <ul
        ref={list}
        className="space-y-0.5"
        onDragOver={(e) => dragging && e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (preview) onChange(preview);
          stop();
        }}
      >
        {shown.flatMap((g) => [
          <li
            key={g.id}
            data-key={g.id}
            tabIndex={0}
            draggable={naming !== g.id}
            aria-label={`${nameOf(g)}, category. Alt+Up or Alt+Down to move.`}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", nameOf(g));
              // Next tick: changing the list while the drag is starting would cancel it
              setTimeout(() => setDragging({ group: g.id }));
            }}
            onDragEnd={stop}
            onDragOver={(e) => overHeading(e, g)}
            onKeyDown={(e) => arrows(e, (by) => stepGroup(g.id, by))}
            className={clsx(
              "!mt-3 flex h-[30px] cursor-grab items-center gap-1.5 rounded-lg border px-1.5 text-xs outline-none transition-colors focus-visible:border-iris-light active:cursor-grabbing",
              moving === g.id ? "border-iris-light bg-ink-2 text-white" : "border-transparent hover:bg-[#1a1d24]",
            )}
          >
            <GripVertical className="h-3.5 w-3.5 flex-shrink-0 text-sidebar-label" aria-hidden="true" />
            {naming === g.id ? (
              <NameField
                name={g.label}
                onDone={(label) => {
                  setNaming(null);
                  if (label !== null && label !== g.label) onChange(groups.map((x) => (x.id === g.id ? { ...x, label } : x)));
                  focus(g.id);
                }}
              />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setNaming(g.id)}
                  title="Rename"
                  aria-label={`Rename ${nameOf(g)}`}
                  className={clsx("group/name flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium", g.label ? "text-sidebar-fg" : "italic text-sidebar-label")}
                >
                  <span className="truncate">{nameOf(g)}</span>
                  <Pencil className="h-3 w-3 flex-shrink-0 text-sidebar-label group-hover/name:text-white" aria-hidden="true" />
                </button>
                {moving && <span className="tnum text-sidebar-label">{g.items.length}</span>}
                {shown.length > 1 && !moving && (
                  <button type="button" onClick={() => remove(g.id)} title="Delete category (its pages stay)" aria-label={`Delete ${nameOf(g)}. Its pages stay.`} className={iconButton}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
          </li>,
          // Moving a whole category shows just the headings
          ...(moving ? [] : g.items).map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.to}
                data-key={item.to}
                tabIndex={0}
                draggable
                aria-label={`${item.label}${item.hidden ? ", hidden" : ""}. Alt+Up or Alt+Down to move.`}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", item.label);
                  setDragging({ page: item.to });
                }}
                onDragEnd={stop}
                onDragOver={(e) => overPage(e, g, item.to)}
                onKeyDown={(e) => arrows(e, (by) => stepPage(item.to, by))}
                className={clsx(
                  "flex h-[34px] cursor-grab items-center gap-2 rounded-lg border border-dashed px-1.5 text-sm font-medium outline-none transition-colors focus-visible:border-iris-light active:cursor-grabbing",
                  page === item.to ? "border-iris-light bg-ink-2 text-white" : "border-ink-3 hover:bg-[#1a1d24]",
                  item.hidden ? "text-sidebar-label" : "text-sidebar-fg",
                )}
              >
                <GripVertical className="h-3.5 w-3.5 flex-shrink-0 text-sidebar-label" aria-hidden="true" />
                <Icon className={clsx("h-4 w-4 flex-shrink-0", item.hidden && "opacity-50")} strokeWidth={1.9} />
                <span className={clsx("flex-1 truncate", item.hidden && "line-through decoration-sidebar-label/60")}>{item.label}</span>
                <button type="button" onClick={() => toggle(item.to)} aria-label={`${item.hidden ? "Show" : "Hide"} ${item.label}`} title={item.hidden ? "Show" : "Hide"} className={iconButton}>
                  {item.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </li>
            );
          }),
          !moving && !g.items.length && (
            <li
              key={`${g.id}-empty`}
              onDragOver={() => page && show(placePage(shown, page, g.id, 0))}
              className="flex h-[34px] items-center justify-center rounded-lg border border-dashed border-ink-3 text-xs text-sidebar-label"
            >
              Drag pages here
            </li>
          ),
        ])}
      </ul>
      {groups.length < 20 && (
        <button
          type="button"
          onClick={add}
          className="mt-3 flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-iris-light transition-colors hover:bg-[#1a1d24] hover:text-white"
        >
          <FolderPlus className="h-4 w-4" strokeWidth={1.9} /> Add category
        </button>
      )}
    </>
  );
}

// The category's name while it's being typed. Enter or clicking away keeps it, Escape doesn't.
function NameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const finish = (result: string | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(result);
  };
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    input.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <input
      ref={input}
      value={value}
      maxLength={30}
      aria-label="Category name"
      placeholder="No heading"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(value.trim())}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(value.trim());
        if (e.key === "Escape") finish(null);
      }}
      className="h-6 min-w-0 flex-1 rounded-md border border-iris-light bg-ink px-1.5 text-xs font-medium text-white outline-none placeholder:text-sidebar-label"
    />
  );
}
