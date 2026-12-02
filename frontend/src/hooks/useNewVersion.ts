import { useEffect } from "react";
import { toast } from "../components/ui/Toast";

// The built app's script, e.g. /assets/index-3f9a1c.js
const scriptOf = (html: string) => html.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null;

// An open tab keeps running the version it loaded. Check now and then (and when the tab comes back
// into view) whether a newer one has been deployed, and offer a reload.
export function useNewVersion() {
  useEffect(() => {
    const current = scriptOf(document.documentElement.innerHTML);
    if (!current) return; // Running from the dev server
    let told = false;
    const check = async () => {
      if (told || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/", { cache: "no-store" });
        const latest = scriptOf(await res.text());
        if (latest && latest !== current) {
          told = true;
          toast("A new version of Rota is ready", "info", { action: { label: "Reload", onClick: () => window.location.reload() }, duration: 10 * 60 * 1000 });
        }
      } catch {
        // Offline: try again later
      }
    };
    const timer = window.setInterval(check, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
}
