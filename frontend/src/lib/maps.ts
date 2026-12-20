import { useLocations } from "../hooks/useLocations";

// Opening a store's location in a map app. Phones open their own default: Apple Maps on iPhone,
// iPad and Mac, and whichever app is set on Android (a geo: link). Elsewhere, Google Maps.

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
}

type App = "default" | "google" | "apple" | "waze";

const ua = () => (typeof navigator === "undefined" ? "" : navigator.userAgent);
const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(ua());
const isAndroid = () => /Android/.test(ua());

export function mapUrl(place: Place, app: App = "default"): string {
  const { latitude: lat, longitude: lng } = place;
  const name = encodeURIComponent(place.name);
  const pick = app === "default" ? (isApple() ? "apple" : isAndroid() ? "geo" : "google") : app;
  switch (pick) {
    case "apple":
      return `https://maps.apple.com/?ll=${lat},${lng}&q=${name}`;
    case "geo":
      return `geo:${lat},${lng}?q=${lat},${lng}(${name})`;
    case "waze":
      return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
    default:
      return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
}

// What the default opens in, for labels ("Open in Apple Maps")
export const defaultMapName = () => (isApple() ? "Apple Maps" : isAndroid() ? "your map app" : "Google Maps");

// Opens a place: https links in a new tab, geo: in the phone's map app
export function openMap(place: Place, app: App = "default") {
  const url = mapUrl(place, app);
  if (url.startsWith("geo:")) window.location.href = url;
  else window.open(url, "_blank", "noopener");
}

// A store by name, if it has a location set (its clock-in location)
export function placeOf(
  locations: { name: string; latitude?: number | null; longitude?: number | null }[] | undefined,
  storeName: string | null | undefined,
): Place | null {
  const store = storeName ? locations?.find((l) => l.name === storeName) : undefined;
  return store && store.latitude != null && store.longitude != null ? { name: store.name, latitude: store.latitude, longitude: store.longitude } : null;
}

export function usePlace(storeName: string | null | undefined): Place | null {
  const { data: locations } = useLocations();
  return placeOf(locations, storeName);
}
