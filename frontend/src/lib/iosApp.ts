import client from "../api/client";
import { isSignedInAs } from "./signInAs";

// The Rota iOS app shows this web app inside itself and adds what only a phone app can: Apple
// notifications, a next-shift widget and clock-in reminders at the store. The two talk through a
// message bridge the app adds to the page. In a browser none of this exists and nothing here runs.

export { askApp, inIosApp, haptic } from "./appBridge";
export type { AppPushState, AppReminderState, AppStatus } from "./appBridge";
import { askApp, inIosApp, type AppStatus } from "./appBridge";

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
