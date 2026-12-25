import { isAndroid } from "./platform";

// The message bridge the Rota iOS app adds to the page, kept free of the app's own imports so any part
// of the web app can use it. In a browser none of this exists and nothing here runs.

interface Bridge {
  postMessage: (message: unknown) => void;
}

declare global {
  interface Window {
    webkit?: { messageHandlers?: { rotaApp?: Bridge } };
    // The app answers each question by calling this
    __rotaAppReply?: (id: number, ok: boolean, value: unknown) => void;
    // The app asks the page to do something (onAppAction)
    __rotaAppDo?: (action: string, value: unknown) => Promise<boolean>;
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

// The iOS app's own feel: system font, no web-style text selection or tap flashes (globals.css)
if (inIosApp()) {
  document.documentElement.classList.add("ios-app");
  // iOS only shows a pressed state (:active) on pages that listen for touches
  document.addEventListener("touchstart", () => {}, { passive: true });
}

type AppAction = (value: unknown) => unknown;
const actions = new Map<string, AppAction>();

// Something the app can ask the page to do, such as move to a page when a tab is tapped. The app hears
// true once it's done, or false if nothing on the page does that (it then does what it can itself).
export function onAppAction(name: string, run: AppAction) {
  actions.set(name, run);
  return () => {
    if (actions.get(name) === run) actions.delete(name);
  };
}

if (inIosApp()) {
  window.__rotaAppDo = async (name, value) => {
    const run = actions.get(name);
    if (!run) return false;
    await run(value);
    return true;
  };
}

// How much of the bottom of the screen the app's own tab bar covers: 0 outside the app, or with no tab bar
export function appTabBarCover(): number {
  const html = document.documentElement;
  if (!html.classList.contains("app-tabs")) return 0;
  return parseFloat(getComputedStyle(html).getPropertyValue("--app-tabbar")) || 0;
}

export type HapticStyle = "success" | "error" | "warning" | "selection" | "light";

// The nearest an Android phone's motor gets to each, in milliseconds on (and off, and on)
const BUZZ: Record<HapticStyle, number | number[]> = { success: [10, 60, 14], error: [18, 50, 18, 50, 18], warning: [14, 70, 14], selection: 5, light: 9 };

// A tap of the phone's haptics, as a native control would give. Does nothing where there's no touch.
export function haptic(style: HapticStyle) {
  if (inIosApp()) askApp("haptic", { style }).catch(() => {});
  // Browsers refuse, with a warning, until the page has been touched
  else if (isAndroid && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(BUZZ[style]);
}
