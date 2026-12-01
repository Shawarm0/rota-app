import clsx from "clsx";
import { Select } from "../ui/Select";
import { useShiftTemplates } from "../../hooks/useShiftTemplates";
import { usePermissions } from "../../hooks/usePermissions";
import type { ShiftTemplate } from "../../types";

// Short form of a template's times for a chip: "07:00"–"15:00" → "07–15", keeping minutes when they matter
function shortTime(t: string) {
  return t.endsWith(":00") ? t.slice(0, 2) : t;
}

// Template picker for shift forms. Offers all-store templates plus those for stores this person can change,
// narrowed to the shift's store once one is chosen. A handful show as one-tap chips; longer lists use a dropdown.
// Picking one hands it to onPick to fill the form.
export function ShiftTemplatePicker({
  store,
  onPick,
  selected,
}: {
  store?: string | null;
  onPick: (template: ShiftTemplate) => void;
  // Highlights the chip whose times match the form
  selected?: { startTime?: string; endTime?: string };
}) {
  const { data: templates } = useShiftTemplates();
  const { canEditStoreId } = usePermissions();

  const usable = (templates ?? []).filter(
    (t) => (!t.locationId || canEditStoreId(t.locationId)) && (!store || !t.location || t.location.name === store),
  );
  if (usable.length === 0) return null;

  if (usable.length > 8) {
    return (
      <Select
        id="shiftTemplate"
        label="Use a template"
        value=""
        onChange={(e) => {
          const template = usable.find((t) => t.id === e.target.value);
          if (template) onPick(template);
        }}
        options={[
          { value: "", label: "Choose a template…" },
          ...usable.map((t) => ({
            value: t.id,
            label: `${t.name} · ${t.startTime}–${t.endTime}${t.location ? ` · ${t.location.name}` : ""}`,
          })),
        ]}
      />
    );
  }

  return (
    <div>
      <div className="mb-2 text-[13px] font-medium text-fg-2">Templates</div>
      <div className="tnum flex flex-wrap gap-1.5">
        {usable.map((t) => {
          const isSelected = selected?.startTime === t.startTime && selected?.endTime === t.endTime;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={isSelected}
              title={t.location ? `${t.name} · ${t.location.name}` : t.name}
              onClick={() => onPick(t)}
              className={clsx(
                "h-8 rounded-full border px-3 text-[13px] font-medium transition-colors",
                isSelected ? "border-iris bg-iris-soft text-iris-ink" : "border-line-strong bg-white text-fg hover:bg-canvas",
              )}
            >
              {t.name} {shortTime(t.startTime)}–{shortTime(t.endTime)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
