import client from "../api/client";
import { isSignedInAs } from "./signInAs";

// The Rota iOS app shows this web app inside itself and adds what only a phone app can: Apple
// notifications, a next-shift widget and clock-in reminders at the store. The two talk through a
// message bridge the app adds to the page. In a browser none of this exists and nothing here runs.

interface Bridge {
  postMessage: (message: unknown) => void;
}

declare global {
  interface Window {
    webkit?: { messageHandlers?: { rotaApp?: Bridge } };
    // The app answers each question by calling this
    __rotaAppReply?: (id: number, ok: boolean, value: unknown) => void;
  }
}

const bridge = () => window.webkit?.messageHandlers?.rotaApp;

// Inside the iOS app (not Safari, and not a home-screen web app)
export const inIosApp = () => !!bridge();

export type AppPushState = "enabled" | "disabled" | "denied";
// "needs-always": on, but the phone only lets Rota see where it is while it's open
export type AppReminderState = "on" | "off" | "needs-always" | "denied";

export interface AppStatus {
  // Who the app's widget and reminders are for; null when signed out
  userId: string | null;
  push: AppPushState;
  reminders: AppReminderState;
  version: string;
}

const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let nextId = 1;

if (inIosApp()) {
  window.__rotaAppReply = (id, ok, value) => {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (ok) w.resolve(value);
    else w.reject(new Error(typeof value === "string" && value ? value : "The app couldn't do that"));
  };
}

// Ask the app to do something; it answers with a value or a message saying why not
export function askApp<T>(action: string, payload?: unknown): Promise<T> {
  const b = bridge();
  if (!b) return Promise.reject(new Error("Only in the Rota app"));
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
    b.postMessage({ id, action, payload: payload ?? null });
  });
}

let linking: Promise<void> | null = null;

// Gives the app its own key for whoever is signed in, so its widget and reminders keep working without
// the web app's sign-in. Done once per person; a "Sign in as" session never touches the phone.
export function linkIosApp(user: { id: string; firstName: string }) {
  if (!inIosApp() || isSignedInAs()) return Promise.resolve();
  linking ??= (async () => {
    const status = await askApp<AppStatus>("status");
    if (status.userId === user.id) return;
    const { data } = await client.post<{ deviceKey: string }>("/devices", { name: "iPhone" });
    await askApp("signIn", { key: data.deviceKey, userId: user.id, firstName: user.firstName });
  })().finally(() => {
    linking = null;
  });
  return linking;
}

// Signing out: the app forgets its key and the server stops sending this phone notifications
export async function unlinkIosApp() {
  if (!inIosApp() || isSignedInAs()) return;
  await askApp("signOut").catch(() => {});
}

// The app found its key no longer works (signed out everywhere, or a password reset): link it again
export function onIosAppNeedsLink(relink: () => void) {
  if (!inIosApp()) return () => {};
  window.addEventListener("rotaapp:relink", relink);
  return () => window.removeEventListener("rotaapp:relink", relink);
}
