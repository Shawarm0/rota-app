import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Check, MousePointerClick, X } from "lucide-react";
import { TopBar } from "../../components/layout/TopBar";
import { StorePicker } from "../../components/layout/StorePicker";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { AttentionList, type AttentionItem } from "../../components/manager/AttentionList";
import { usePermissions } from "../../hooks/usePermissions";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneRequests } from "../../phone/Requests";

// Everything waiting on a manager, in one place: cover, holidays and requests from other stores.
// On wide screens the chosen request's details sit beside the list.
function RequestsPageDesktop() {
  const { isManager } = usePermissions();
  const isWide = useMediaQuery("(min-width: 1280px)");
  const navigate = useNavigate();
  const [selected, setSelected] = useState<AttentionItem | null>(null);
  // Wide screens show one request's details: the first to start with, and after a decision the
  // next one, so a list can be worked through without picking each
  const [items, setItems] = useState<AttentionItem[]>([]);
  const lastIndex = useRef(0);
  useEffect(() => {
    if (!isWide) return;
    const i = selected ? items.findIndex((x) => x.id === selected.id) : -1;
    if (i >= 0) {
      lastIndex.current = i;
      if (items[i] !== selected) setSelected(items[i]);
      return;
    }
    setSelected(items.length ? items[Math.min(lastIndex.current, items.length - 1)] : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, isWide]);
  if (!isManager) return <Navigate to="/" replace />;

  const decide = async (approve: boolean) => {
    if (!selected) return;
    if (!approve && selected.askDecline) {
      if (!(await selected.askDecline())) return;
    } else (approve ? selected.onApprove : selected.onDecline)?.();
    // On to the next one straight away; the decided one drops out of the list when it reloads
    const i = items.findIndex((x) => x.id === selected.id);
    const rest = items.filter((x) => x.id !== selected.id);
    lastIndex.current = Math.max(0, i);
    setSelected(rest.length ? rest[Math.min(Math.max(0, i), rest.length - 1)] : null);
  };

  return (
    <>
      <TopBar title="Requests" subtitle={`Cover, holidays and staff asked to work at another ${term.store}`} actions={<StorePicker screen="requests" />} />
      <div className="grid max-w-[1280px] gap-5 px-4 pb-10 pt-3 md:px-8 md:pt-0 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <Card padding={false} className="overflow-hidden">
          <div className="pt-2" />
          <AttentionList screen="requests" selectable selectedId={selected?.id} onSelect={isWide ? setSelected : undefined} onShown={setItems} />
        </Card>

        <Card className="hidden xl:sticky xl:top-6 xl:block">
          {!selected ? (
            <div className="flex flex-col items-center py-10 text-center">
              <MousePointerClick className="h-6 w-6 text-fg-3" />
              <p className="mt-3 text-sm font-medium">Choose a request</p>
              <p className="mt-1 text-[13px] text-fg-3">See what approving it changes before you decide.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-3">
                  {selected.kind === "holiday" ? "Holiday request" : selected.kind === "store" ? `Work at another ${term.store}` : "Open shift"}
                </p>
                <h2 className="mt-1 text-[17px] font-semibold">{selected.title}</h2>
                <p className="tnum text-[13px] text-fg-3">{selected.meta}</p>
              </div>
              {selected.impact && (
                <div className="rounded-xl bg-canvas px-3.5 py-3">
                  <p className="text-[12px] font-semibold text-fg-2">If you approve</p>
                  <p className="mt-0.5 text-[13px] text-fg">{selected.impact}</p>
                  {!!selected.details?.length && (
                    <ul className="tnum mt-2 space-y-1 text-[13px] text-fg-2">
                      {selected.details.map((d) => (
                        <li key={d} className="flex items-center gap-2">
                          <span className="hatch-open h-3 w-5 rounded border border-line" /> {d}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!!selected.details?.length && <p className="mt-2 text-[12px] text-fg-3">They'll show in Shifts to cover.</p>}
                </div>
              )}
              {selected.onApprove ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => decide(false)}>
                    <X className="h-4 w-4" /> Decline
                  </Button>
                  <Button variant="dark" onClick={() => decide(true)}>
                    <Check className="h-4 w-4" strokeWidth={2.4} /> Approve
                  </Button>
                </div>
              ) : (
                <Button variant="secondary" onClick={() => navigate("/manager/shifts-to-cover")}>
                  Find cover
                </Button>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function RequestsPage() {
  return useIsDesktop() ? <RequestsPageDesktop /> : <PhoneRequests />;
}
