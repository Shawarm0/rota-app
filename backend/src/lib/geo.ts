// Distance in metres between two points on the Earth (haversine)
export function distanceMetres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const DEFAULT_CLOCK_RADIUS = 100;
// A phone that can only place itself to within this many metres isn't trusted to clock in
export const WORST_ACCURACY = 500;
// How much of a phone's stated accuracy counts in its favour (stops a vague fix stretching the circle too far)
export const ACCURACY_ALLOWANCE = 100;

// "450 m", "1.2 km"
export const distanceText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

export interface ClockArea {
  name: string;
  latitude: number;
  longitude: number;
  radius: number;
}

// Whether someone may clock in at a store from where their phone says they are
export function judgeClockIn(area: ClockArea, position: { latitude: number; longitude: number; accuracy: number } | null | undefined) {
  if (!position) return { ok: false as const, status: 400, message: `Turn on location to clock in at ${area.name}` };
  if (position.accuracy > WORST_ACCURACY) {
    return {
      ok: false as const,
      status: 400,
      message: "Your phone couldn't work out exactly where you are. Turn on precise location, or try again near a window.",
    };
  }
  const distance = distanceMetres(position, area);
  if (distance - Math.min(position.accuracy, ACCURACY_ALLOWANCE) > area.radius) {
    return { ok: false as const, status: 403, message: `You're ${distanceText(distance)} from ${area.name}. You can clock in once you're there.` };
  }
  return { ok: true as const, distance: Math.round(distance) };
}
