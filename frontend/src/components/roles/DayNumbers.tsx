import clsx from "clsx";
import { tintSolid } from "../calendar/calendarUtils";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// The number most days have, to pick out the ones that differ
export const usual = (days: number[]) => [...days].sort((a, b) => days.filter((n) => n === b).length - days.filter((n) => n === a).length)[0] ?? 0;

// Seven small boxes, one for each day, typed over or stepped with the arrow keys
export function DayNumbers({ days, onChange, what, color, disabled, roomy }: { days: number[]; onChange: (days: number[]) => void; what: string; color?: string; disabled?: boolean; roomy?: boolean }) {
  const common = usual(days);
  return (
    <div className={clsx("grid grid-cols-7", roomy ? "gap-2" : "gap-[3px]")}>
      {DAYS.map((d, i) => {
        const differs = !!color && days[i] !== common;
        return (
          <label
            key={d}
            className={clsx("flex flex-col items-center rounded-[7px] bg-white pt-1 text-fg-2 focus-within:ring-2 focus-within:ring-iris", roomy && "border border-line")}
            style={differs ? { backgroundColor: tintSolid(color!, 0.2) } : undefined}
          >
            <span className="text-[11.5px] leading-[14px]" aria-hidden="true">
              {roomy ? d.slice(0, 3) : d[0]}
            </span>
            <input
              type="text"
              inputMode="numeric"
              aria-label={`${what} on ${d}`}
              value={days[i]}
              disabled={disabled}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                const by = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
                if (!by) return;
                e.preventDefault();
                onChange(days.map((n, j) => (j === i ? Math.min(99, Math.max(0, n + by)) : n)));
              }}
              onChange={(e) => onChange(days.map((n, j) => (j === i ? Math.min(99, Number(e.target.value.replace(/\D/g, "")) || 0) : n)))}
              className={clsx("tnum w-full bg-transparent text-center font-semibold text-fg outline-none disabled:cursor-not-allowed", roomy ? "h-9 text-[16px]" : "h-6 text-[13px]")}
            />
          </label>
        );
      })}
    </div>
  );
}
