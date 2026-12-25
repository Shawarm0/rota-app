import type { QueryClient } from "@tanstack/react-query";

// Whether Rota can be reached: the phone's own word for having no signal, and failed requests for when it
// has some but nothing gets through (a store's Wi-Fi with no internet, say).

let unreachable = false;
const listeners = new Set<() => void>();

const set = (next: boolean) => {
  if (next === unreachable) return;
  unreachable = next;
  listeners.forEach((l) => l());
};

// No answer at all. The service worker answers for a server it can't reach (public/sw.js).
const noAnswer = (error: unknown) => {
  const e = error as { code?: string; response?: { status: number; data?: { error?: unknown } } } | null;
  return e?.code === "ERR_NETWORK" || (e?.response?.status === 503 && e.response.data?.error === "Offline");
};

export function watchConnection(client: QueryClient) {
  client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated") return;
    if (e.action.type === "success" && !e.action.manual) set(false);
    else if ((e.action.type === "failed" || e.action.type === "error") && noAnswer(e.action.error)) set(true);
  });
  // Back in signal: whatever's asked for next says whether it gets through
  window.addEventListener("online", () => set(false));
}

export const isConnected = () => navigator.onLine && !unreachable;

export function onConnectionChange(changed: () => void) {
  listeners.add(changed);
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
}
