import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import client from "../api/client";
import { useAuthStore } from "../stores/authStore";
import { roleLabel } from "./navigation";
import { askApp, inIosApp, onAppAction } from "./appBridge";
import { themeSupportPanel } from "./supportTheme";

// "Report a problem": the Tickets widget, loaded only when the server has a Tickets site set
// (TICKETS_URL and TICKETS_KEY). No floating button: it opens from the sidebar, the phone's More
// menu, Settings and search. In the iOS app it opens the app's own screen instead (appReport), which
// sends to the same Tickets site, with the widget as the fallback.

interface SupportConfig {
  enabled: boolean;
  widgetUrl?: string;
  key?: string;
  version?: string;
}

interface TicketsApi {
  open: () => void;
  identify: (p: { id?: string; name?: string; email?: string }) => void;
  setContext: (v: Record<string, string | number | boolean | null>) => void;
}
const tickets = () => (window as unknown as { Tickets?: TicketsApi }).Tickets;

export function useSupportConfig() {
  return useQuery({
    queryKey: ["support"],
    queryFn: async () => (await client.get<SupportConfig>("/support")).data,
    staleTime: Infinity,
    retry: false,
  });
}

// The config, once loaded, for openSupport (which runs outside React)
let config: SupportConfig | undefined;

// Who's reporting and where, so tickets arrive with it
function reporter() {
  const user = useAuthStore.getState().user;
  if (!user) return null;
  return {
    identity: { id: user.id, name: `${user.firstName} ${user.lastName}`, email: user.email },
    context: {
      role: roleLabel(user.role, !!user.isAssistantManager),
      business: user.business?.name ?? null,
      store: user.location?.name ?? null,
    },
  };
}

function describe() {
  const who = reporter();
  const t = tickets();
  if (!t || !who) return;
  t.identify(who.identity);
  t.setContext(who.context);
}

// The reports sent from this device, where the widget keeps them, so the app and the widget list the
// same ones
interface StoredReport {
  token: string;
  number?: number;
  ref?: string;
  title: string;
}
const reportsKey = (key: string) => `tickets:${key.slice(0, 10)}`;

function storedReports(key: string): StoredReport[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(reportsKey(key)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// The app's own "Report a problem": what it needs to send to the Tickets site as the widget would
function appReport() {
  const who = reporter();
  if (!config?.enabled || !config.widgetUrl || !config.key || !who) return null;
  return {
    base: new URL(config.widgetUrl).origin,
    key: config.key,
    version: config.version ?? null,
    reporter: who.identity,
    context: who.context,
    url: location.href,
    userAgent: navigator.userAgent,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    reports: storedReports(config.key),
  };
}

// Loads the widget once, after sign-in
export function useSupportWidget() {
  const { data } = useSupportConfig();
  const user = useAuthStore((s) => s.user);
  useEffect(() => {
    config = data;
    if (!inIosApp() || !data?.key) return;
    const key = data.key;
    // The app sent a report, or found one gone: kept where the widget looks too
    return onAppAction("reports", (list) => {
      if (!Array.isArray(list)) return;
      try {
        localStorage.setItem(reportsKey(key), JSON.stringify(list.slice(0, 30)));
      } catch {
        // Storage full or blocked: the app still shows them until it closes
      }
    });
  }, [data]);
  useEffect(() => {
    if (!data?.enabled || !data.widgetUrl || !data.key || document.getElementById("tickets-script")) return;
    const s = document.createElement("script");
    s.id = "tickets-script";
    s.src = data.widgetUrl;
    s.async = true;
    s.dataset.key = data.key;
    s.dataset.button = "none";
    s.dataset.color = "#5B5BD6";
    if (data.version) s.dataset.version = data.version;
    const ready = () => {
      themeSupportPanel();
      describe();
    };
    window.addEventListener("tickets:ready", ready, { once: true });
    document.body.append(s);
  }, [data]);
  // Signed in as someone else (or details changed): keep it current
  useEffect(() => {
    describe();
  }, [user?.id, user?.firstName, user?.lastName, user?.email, user?.location?.name]);
}

export function openSupport() {
  describe();
  const report = inIosApp() ? appReport() : null;
  if (!report) return void tickets()?.open();
  // An older app without its own screen says so, and gets the widget
  askApp("report", report).catch(() => tickets()?.open());
}
