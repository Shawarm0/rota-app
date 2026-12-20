import clsx from "clsx";
import { Navigation } from "lucide-react";
import { defaultMapName, mapUrl, usePlace } from "../../lib/maps";

// "Directions" to a store, in the phone's own map app. Nothing shows if the store has no location.
export function DirectionsLink({ storeName, className }: { storeName: string | null | undefined; className?: string }) {
  const place = usePlace(storeName);
  if (!place) return null;
  const url = mapUrl(place);
  return (
    <a
      href={url}
      {...(url.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      title={`Open ${place.name} in ${defaultMapName()}`}
      className={clsx("inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline", className)}
    >
      <Navigation className="h-3.5 w-3.5" /> Directions
    </a>
  );
}
