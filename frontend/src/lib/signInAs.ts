import type { User } from "../types";

// "Sign in as": a system admin opens a tab signed in as someone else. It's kept in that tab only
// (sessionStorage), so the admin's own tabs stay signed in as the admin. It has no refresh token and
// ends by itself after a few hours.

const KEY = "signInAs";
export const HANDOFF = "signInAsHandoff:";

export interface SignInAs {
  accessToken: string;
  user: User;
  // The admin's name, for the banner
  admin: string;
  expiresAt: string;
}

// The admin's tab leaves the details in localStorage under a one-off key named in the new tab's address
function claimHandoff() {
  try {
    const params = new URLSearchParams(window.location.search);
    const nonce = params.get("signin-as");
    if (!nonce) return;
    const raw = localStorage.getItem(HANDOFF + nonce);
    localStorage.removeItem(HANDOFF + nonce);
    if (raw) {
      const { at, ...data } = JSON.parse(raw) as SignInAs & { at: number };
      if (Date.now() - at < 60_000) sessionStorage.setItem(KEY, JSON.stringify(data));
    }
    params.delete("signin-as");
    const query = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
  } catch {
    // Storage unavailable: this tab just stays as whoever is signed in
  }
}

function read(): SignInAs | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as SignInAs;
    if (new Date(value.expiresAt).getTime() <= Date.now()) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

claimHandoff();

// Read once when the app loads; ending it reloads the page
export const signedInAs = read();

export function isSignedInAs() {
  return signedInAs !== null && read() !== null;
}

export function saveSignInAsUser(user: User) {
  const current = read();
  if (current) sessionStorage.setItem(KEY, JSON.stringify({ ...current, user }));
}

// Back to the admin's own account: close the tab if it was opened for this, otherwise go to the admin pages
export function endSignInAs() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to remove
  }
  window.close();
  window.location.href = "/admin";
}
