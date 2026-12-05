import * as adminApi from "../api/admin.api";
import { HANDOFF } from "./signInAs";

// Kept apart from signInAs.ts, which the sign-in store reads at startup, so neither imports the other's API client

// Called from the admin's tab. The new tab opens straight away (so pop-up blockers allow it) and
// is pointed at the app once the server has said yes.
export async function openSignInAs(userId: string) {
  const tab = window.open("about:blank", "_blank");
  try {
    const data = await adminApi.signInAs(userId);
    const nonce = crypto.randomUUID();
    localStorage.setItem(HANDOFF + nonce, JSON.stringify({ ...data, at: Date.now() }));
    // The new tab takes it at once; never leave a token lying around if it didn't
    window.setTimeout(() => localStorage.removeItem(HANDOFF + nonce), 60_000);
    const url = `/?signin-as=${nonce}`;
    if (tab) tab.location.href = url;
    else window.open(url, "_blank");
  } catch (err) {
    tab?.close();
    throw err;
  }
}
