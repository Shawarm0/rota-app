import { LayoutTemplate, Plus, Trash2 } from "lucide-react";
import { PhonePage, BarButton, PhoneEmpty, PhoneLoading } from "./ui";
import { SwipeRow } from "./SwipeRow";
import { StorePicker } from "../components/layout/StorePicker";
import { formatHours, shiftHours } from "../lib/time";
import { term } from "../lib/terms";
import type { ShiftTemplate } from "../types";

interface PhoneTemplatesProps {
  templates: ShiftTemplate[] | undefined;
  loading: boolean;
  canManage: (t: ShiftTemplate) => boolean;
  onOpen: (t: ShiftTemplate | "new") => void;
  onDelete: (t: ShiftTemplate) => void;
}

// Shift templates as a list: tap one to change it, swipe left to delete, + for a new one
export function PhoneTemplates({ templates, loading, canManage, onOpen, onDelete }: PhoneTemplatesProps) {
  return (
    <PhonePage
      title="Shift templates"
      subtitle="Presets that fill in a shift's times in one tap"
      right={
        <BarButton label="New template" onClick={() => onOpen("new")}>
          <Plus />
        </BarButton>
      }
      header={<StorePicker screen="templates" className="self-start" />}
    >
      {loading ? (
        <PhoneLoading rows={3} />
      ) : !templates?.length ? (
        <PhoneEmpty icon={LayoutTemplate} title="No shift templates">
          Tap + to make one, like “Morning 09:00–17:00”, and fill in shifts in one tap.
        </PhoneEmpty>
      ) : (
        <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
          {templates.map((t) => {
            const mine = canManage(t);
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{t.name}</span>
                  <span className="block truncate text-[13px] text-fg-3">{[t.location?.name ?? `All ${term.stores}`, t.notes].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="tnum flex-shrink-0 text-right">
                  <span className="block text-[15px] font-semibold text-iris-ink">
                    {t.startTime} – {t.endTime}
                  </span>
                  <span className="block text-[13px] text-fg-3">{formatHours(shiftHours(t.startTime, t.endTime))}</span>
                </span>
              </>
            );
            return mine ? (
              <SwipeRow key={t.id} trailing={{ label: "Delete", icon: Trash2, tone: "bad", onAction: () => onDelete(t) }}>
                <button type="button" onClick={() => onOpen(t)} className="flex w-full items-center gap-3 bg-white px-4 py-3 text-left active:bg-line-soft">
                  {body}
                </button>
              </SwipeRow>
            ) : (
              <div key={t.id} className="flex items-center gap-3 px-4 py-3">
                {body}
              </div>
            );
          })}
        </div>
      )}
    </PhonePage>
  );
}
