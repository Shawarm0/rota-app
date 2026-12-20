import { useEffect, useId, useRef, useState } from "react";
import { Clock } from "lucide-react";
import clsx from "clsx";
import { Popover } from "./Popover";
import { fieldClass } from "./styles";
import { parseTime } from "../../lib/time";

// "17:00" → "5pm", a hint beside each hour for anyone used to the 12-hour clock
function twelveHour(t: string) {
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
}

const SLOTS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

interface TimeFieldProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  wrapperClassName?: string;
}

// A 24-hour time you can type ("930") or pick from half-hour steps, instead of the browser's AM/PM field
export function TimeField({ id, label, value, onChange, error, placeholder = "HH:MM", wrapperClassName }: TimeFieldProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  const listId = `${fieldId}-list`;
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // Whether the last thing they did was type (Enter keeps what they typed) or move through the list
  const typed = useRef(false);
  // How the list should follow the highlight: centred when it opens or they type, just kept in view for the
  // arrow keys, and not at all for the mouse (scrolling under the pointer would highlight the next time,
  // which would scroll again, and so on)
  const follow = useRef<"center" | "nearest" | null>("center");
  const highlight = (i: number | ((i: number) => number), how: "center" | "nearest" | null) => {
    follow.current = how;
    setActive(i);
  };

  useEffect(() => setDraft(value), [value]);

  // Highlight the slot nearest what's typed (or the current value) and scroll it into the middle
  const nearest = (t: string | null) => {
    if (!t) return -1;
    const [h, m] = t.split(":").map(Number);
    return Math.min(47, h * 2 + (m >= 45 ? 2 : m >= 15 ? 1 : 0));
  };
  useEffect(() => {
    if (!open || active < 0 || !follow.current) return;
    const el = list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`);
    const box = list.current;
    if (!el || !box) return;
    if (follow.current === "center") box.scrollTop = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2;
    else if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight;
  }, [open, active]);

  const commit = (t: string | null) => {
    if (t) {
      setInvalid(false);
      setDraft(t);
      if (t !== value) onChange(t);
    } else if (draft.trim()) {
      setInvalid(true);
    } else {
      setDraft(value);
    }
  };

  const show = () => {
    typed.current = false;
    highlight(nearest(parseTime(draft) || value), "center");
    setOpen(true);
  };

  return (
    <div className={clsx("min-w-0 space-y-1.5", wrapperClassName)}>
      {label && (
        <label htmlFor={fieldId} className="block text-[13px] font-medium text-fg-2">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          ref={input}
          id={fieldId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={error || invalid ? true : undefined}
          autoComplete="off"
          inputMode="numeric"
          placeholder={placeholder}
          value={draft}
          onFocus={show}
          onClick={show}
          onChange={(e) => {
            setDraft(e.target.value);
            typed.current = true;
            setInvalid(false);
            setOpen(true);
            const t = parseTime(e.target.value);
            if (t) highlight(nearest(t), "center");
          }}
          onBlur={() => {
            commit(parseTime(draft));
            setOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              typed.current = false;
              setOpen(true);
              highlight((i) => Math.min(47, Math.max(0, (i < 0 ? nearest(value) : i) + (e.key === "ArrowDown" ? 1 : -1))), "nearest");
            } else if (e.key === "Enter") {
              // Enter picks the time but doesn't submit the form underneath
              if (open) e.preventDefault();
              const parsed = parseTime(draft);
              commit(typed.current || active < 0 ? parsed : SLOTS[active]);
              setOpen(false);
            } else if (e.key === "Tab") {
              setOpen(false);
            }
          }}
          className={clsx(fieldClass, "tnum pr-9", error || invalid ? "border-red-300" : "border-line-strong")}
        />
        <Clock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
      </div>
      {(error || invalid) && <p className="text-[13px] text-bad">{error || "Use 24-hour time, like 09:30"}</p>}
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={input} matchWidth role="presentation" className="overflow-hidden p-1">
        <div ref={list} id={listId} role="listbox" aria-label={label || "Times"} className="tnum relative max-h-56 overflow-y-auto">
          {SLOTS.map((t, i) => (
            <div
              key={t}
              id={`${listId}-${i}`}
              data-i={i}
              role="option"
              aria-selected={t === value}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => highlight(i, null)}
              onClick={() => {
                commit(t);
                setOpen(false);
              }}
              className={clsx(
                "flex cursor-pointer items-center justify-between rounded-lg px-3 py-1.5 text-sm",
                i === active ? "bg-line-soft text-fg" : "text-fg-2",
                t === value && "font-semibold text-iris",
              )}
            >
              {t}
              {i % 2 === 0 && <span className="text-[11px] text-fg-3">{twelveHour(t)}</span>}
            </div>
          ))}
        </div>
      </Popover>
    </div>
  );
}
