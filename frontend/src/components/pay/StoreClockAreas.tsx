import { useState } from "react";
import { ExternalLink, LocateFixed, MapPin } from "lucide-react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { Segmented } from "../ui/Segmented";
import { useSetClockArea } from "../../hooks/useTime";
import { currentPosition, mapLink, parseCoordinates } from "../../lib/geolocation";
import type { Location } from "../../types";
import { term } from "../../lib/terms";

const RADII = ["50", "100", "200", "500"] as const;
type Radius = (typeof RADII)[number];

// Setting one store's clock-in location: stand in the store and use the phone's location, or paste
// coordinates from a map
export function ClockAreaModal({ store, onClose }: { store: Location | null; onClose: () => void }) {
  const save = useSetClockArea();
  const [text, setText] = useState("");
  const [radius, setRadius] = useState<Radius>("100");
  const [locating, setLocating] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  // Fill in what's saved each time it opens
  if (store && opened !== store.id) {
    setOpened(store.id);
    setText(store.latitude != null && store.longitude != null ? `${store.latitude.toFixed(6)}, ${store.longitude.toFixed(6)}` : "");
    setRadius((RADII.find((r) => Number(r) === store.clockRadiusMeters) ?? "100") as Radius);
    setHint(null);
  }
  if (!store && opened) setOpened(null);

  const coords = parseCoordinates(text);
  const useHere = async () => {
    setLocating(true);
    setHint(null);
    try {
      const p = await currentPosition();
      setText(`${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}`);
      setHint(p.accuracy > 50 ? `Your phone placed you to within ${Math.round(p.accuracy)} m. For a closer fix, try again near the middle of the ${term.store}.` : null);
    } catch (err) {
      setHint((err as Error).message);
    } finally {
      setLocating(false);
    }
  };

  return (
    <Modal
      open={!!store}
      onClose={onClose}
      title={`Clock-in location · ${store?.name ?? ""}`}
      description={`Staff can only clock in when their phone is this close to the ${term.store}`}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {store?.latitude != null ? (
            // On phones, a row of its own under Cancel and Save
            <Button variant="ghost" className="max-sm:order-last max-sm:!basis-full" onClick={() => store && save.mutate({ locationId: store.id, area: null }, { onSuccess: onClose })}>
              Let staff clock in anywhere
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button
              disabled={!coords}
              loading={save.isPending}
              onClick={() => store && coords && save.mutate({ locationId: store.id, area: { ...coords, radiusMeters: Number(radius) } }, { onSuccess: onClose })}
            >
              Save
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Button variant="secondary" onClick={useHere} loading={locating} className="self-start">
            <LocateFixed className="h-4 w-4" /> Use where I am now
          </Button>
          <p className="text-[13px] text-fg-3">Best done standing in the {term.store}. Or paste the {term.store}'s coordinates from Google Maps (right-click the {term.store}, then click the numbers).</p>
        </div>
        <Input
          id="clockAreaCoords"
          label="Coordinates"
          placeholder="53.546510, -2.778230"
          value={text}
          onChange={(e) => setText(e.target.value)}
          error={text.trim() && !coords ? "Paste them like 53.546510, -2.778230" : undefined}
        />
        {hint && <p className="-mt-2 text-[13px] text-warn">{hint}</p>}
        {coords && (
          <a href={mapLink(coords.latitude, coords.longitude)} target="_blank" rel="noreferrer" className="-mt-2 inline-flex items-center gap-1 text-[13px] text-iris hover:underline">
            Check it on a map <ExternalLink className="h-3 w-3" />
          </a>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg-2">How close staff must be</span>
          <Segmented<Radius> label="How close staff must be" value={radius} onChange={setRadius} options={RADII.map((r) => ({ value: r, label: `${r} m` }))} />
          <p className="text-[13px] text-fg-3">100 m suits most shops. Phones indoors can be out by 20–50 m, so very small circles can stop people who are really there.</p>
        </div>
      </div>
    </Modal>
  );
}

// Each store's clock-in location, for the owner
export function StoreClockAreas({ stores }: { stores: Location[] }) {
  const [editing, setEditing] = useState<Location | null>(null);
  if (!stores.length) return null;
  return (
    <section className="border-t border-line-soft pt-4">
      <h3 className="text-sm font-semibold">Clock-in location</h3>
      <p className="mb-3 mt-0.5 text-[13px] text-fg-3">Set where {term.aStore} is, and staff can only clock in when they're there.</p>
      <ul className="flex flex-col gap-2">
        {stores.map((s) => {
          const set = s.latitude != null && s.longitude != null;
          return (
            <li key={s.id} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 text-sm">
                <MapPin className={set ? "h-4 w-4 flex-shrink-0 text-ok" : "h-4 w-4 flex-shrink-0 text-fg-3"} />
                <span className="truncate">
                  {s.name}
                  <span className="text-fg-3"> · {set ? `within ${s.clockRadiusMeters ?? 100} m` : "anywhere"}</span>
                </span>
              </span>
              <Button size="sm" variant="secondary" onClick={() => setEditing(s)}>
                {set ? "Change" : "Set location"}
              </Button>
            </li>
          );
        })}
      </ul>
      <ClockAreaModal store={editing} onClose={() => setEditing(null)} />
    </section>
  );
}
