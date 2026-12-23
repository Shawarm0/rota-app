import type { Position } from "../api/time.api";
import { term } from "./terms";
import { askApp, inIosApp } from "./iosApp";

// Where the phone is right now, for clocking in. Asks permission the first time.
// Fails with a message a person can act on.
export function currentPosition(): Promise<Position> {
  // The iOS app asks the phone itself: one permission prompt for the app, not another for the page
  if (inIosApp()) return askApp<Position>("currentPosition");
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("This browser can't share your location, so you can't clock in from it."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error(`Rota needs your location to clock in at this ${term.store}. Allow location for this site in your browser or phone settings, then try again.`));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error("Finding where you are took too long. Try again, ideally near a window."));
        } else {
          reject(new Error("Couldn't find where you are. Check location is turned on and try again."));
        }
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

// "53.54651, -2.77823" or "53.54651,-2.77823" (as Google Maps copies them)
export function parseCoordinates(text: string): { latitude: number; longitude: number } | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const latitude = Number(m[1]);
  const longitude = Number(m[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

export const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;
