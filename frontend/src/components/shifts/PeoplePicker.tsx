import { useId, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import clsx from "clsx";
import { Popover } from "../ui/Popover";
import { Avatar } from "../ui/Avatar";
import { fieldClass } from "../ui/styles";
import type { Availability } from "../../hooks/useAvailability";
import type { User } from "../../types";

const toneClass = {
  ok: "bg-ok-soft text-ok-ink",
  warn: "bg-warn-soft text-warn-ink",
  bad: "bg-bad-soft text-bad",
};

export function AvailabilityChip({ a, className }: { a: Availability; className?: string }) {
  return <span className={clsx("tnum inline-flex flex-shrink-0 items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium", toneClass[a.tone], className)}>{a.label}</span>;
}

// A hatched circle for "no one yet", matching open shifts on the calendar
export function OpenAvatar({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={clsx("hatch-open inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-line text-xs font-semibold text-fg-3", className)}>
      ?
    </span>
  );
}

interface PeoplePickerProps {
  id?: string;
  label?: string;
  people: User[];
  value: string;
  onChange: (userId: string) => void;
  // Shown as the first choice for no one; leave out to require a person
  noneLabel?: string;
  noneHint?: string;
  // Free, working or on holiday that day, for the times in the form
  availability?: (userId: string) => Availability;
  // Store shown under each name; defaults to their home store
  subtitle?: (u: User) => string | undefined;
  error?: string;
}

// Search staff by name, with their store and whether they're free, instead of a long dropdown
export function PeoplePicker({ id, label, people, value, onChange, noneLabel, noneHint, availability, subtitle, error }: PeoplePickerProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const anchor = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const selected = people.find((p) => p.id === value);
  const sub = (u: User) => subtitle?.(u) ?? u.location?.name;

  // Free people first, then busy, then unavailable; alphabetical within each
  const rank = { ok: 0, warn: 1, bad: 2 };
  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = people.filter((p) => !q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) || sub(p)?.toLowerCase().includes(q));
    const withA = matches.map((p) => ({ person: p, a: availability?.(p.id) }));
    if (availability) withA.sort((x, y) => rank[x.a!.tone] - rank[y.a!.tone]);
    const rows: ({ kind: "none" } | { kind: "person"; person: User; a?: Availability })[] = [];
    if (noneLabel && (!q || noneLabel.toLowerCase().includes(q))) rows.push({ kind: "none" });
    withA.forEach((r) => rows.push({ kind: "person", ...r }));
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, query, availability, noneLabel]);

  const show = () => {
    setQuery("");
    const idx = options.findIndex((o) => (o.kind === "none" ? value === "" : o.person.id === value));
    setActive(Math.max(0, idx));
    setOpen(true);
    requestAnimationFrame(() => search.current?.focus());
  };
  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
    anchor.current?.focus();
  };
  const scrollTo = (i: number) => list.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" });
  const selectedA = selected && availability ? availability(selected.id) : undefined;

  return (
    <div className="min-w-0 space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-[13px] font-medium text-fg-2">
          {label}
        </label>
      )}
      <button
        ref={anchor}
        id={fieldId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if ((e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") && !open) {
            e.preventDefault();
            show();
          }
        }}
        className={clsx(
          fieldClass,
          "flex h-auto min-h-[46px] items-center gap-2.5 py-1.5 text-left",
          error ? "border-red-300" : "border-line-strong",
          open && "border-iris ring-[3px] ring-iris-tint",
        )}
      >
        {selected ? (
          <>
            <Avatar userId={selected.id} firstName={selected.firstName} lastName={selected.lastName} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium leading-5 text-fg">
                {selected.firstName} {selected.lastName}
              </span>
              {sub(selected) && <span className="block truncate text-[12px] leading-4 text-fg-3">{sub(selected)}</span>}
            </span>
            {selectedA && selectedA.tone !== "ok" && <AvailabilityChip a={selectedA} />}
          </>
        ) : (
          <>
            <OpenAvatar className="h-7 w-7" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium leading-5 text-fg">{noneLabel ?? "Choose someone"}</span>
              {noneHint && <span className="block truncate text-[12px] leading-4 text-fg-3">{noneHint}</span>}
            </span>
          </>
        )}
        <ChevronsUpDown className="h-4 w-4 flex-shrink-0 text-fg-3" />
      </button>
      {error && <p className="text-[13px] text-bad">{error}</p>}

      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} matchWidth role="presentation" className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line-soft px-3">
          <Search className="h-4 w-4 flex-shrink-0 text-fg-3" />
          <input
            ref={search}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next = Math.min(options.length - 1, Math.max(0, active + (e.key === "ArrowDown" ? 1 : -1)));
                setActive(next);
                scrollTo(next);
              } else if (e.key === "Enter") {
                e.preventDefault();
                const o = options[active];
                if (o) choose(o.kind === "none" ? "" : o.person.id);
              } else if (e.key === "Tab") {
                setOpen(false);
              }
            }}
            role="combobox"
            aria-controls={`${fieldId}-list`}
            aria-expanded="true"
            aria-activedescendant={options[active] ? `${fieldId}-opt-${active}` : undefined}
            aria-label="Search people"
            placeholder="Search people"
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-3"
          />
        </div>
        <div ref={list} id={`${fieldId}-list`} role="listbox" aria-label={label || "People"} className="max-h-[min(320px,50dvh)] overflow-y-auto p-1">
          {options.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-fg-3">No one matches “{query}”</div>}
          {options.map((o, i) => {
            const isSel = o.kind === "none" ? value === "" : o.person.id === value;
            return (
              <div
                key={o.kind === "none" ? "_none" : o.person.id}
                id={`${fieldId}-opt-${i}`}
                data-i={i}
                role="option"
                aria-selected={isSel}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o.kind === "none" ? "" : o.person.id)}
                className={clsx("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2", i === active && "bg-line-soft")}
              >
                {o.kind === "none" ? (
                  <>
                    <OpenAvatar className="h-7 w-7" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{noneLabel}</span>
                      {noneHint && <span className="block truncate text-[12px] text-fg-3">{noneHint}</span>}
                    </span>
                  </>
                ) : (
                  <>
                    <Avatar userId={o.person.id} firstName={o.person.firstName} lastName={o.person.lastName} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {o.person.firstName} {o.person.lastName}
                      </span>
                      {sub(o.person) && <span className="block truncate text-[12px] text-fg-3">{sub(o.person)}</span>}
                    </span>
                    {o.a && <AvailabilityChip a={o.a} />}
                  </>
                )}
                <Check className={clsx("h-4 w-4 flex-shrink-0 text-iris", !isSel && "invisible")} />
              </div>
            );
          })}
        </div>
      </Popover>
    </div>
  );
}
