import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import client from "../api/client";
import { useAuthStore } from "../stores/authStore";
import { roleLabel } from "./navigation";
import { askApp, inIosApp, onAppAction } from "./appBridge";
import { putReportsAway, saveReports, showReportsOf, storedReports } from "./ownReports";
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

// The ticket's sender and the list of reports are whoever is signed in
function describe() {
  const who = reporter();
  if (!who) return;
  if (config?.key) showReportsOf(config.key, who.identity.id);
  const t = tickets();
  if (!t) return;
  t.identify(who.identity);
  t.setContext(who.context);
}

// Someone signed out, or someone else signed in. The widget remembers the report that was open and
// anything half-typed for as long as the page is, so it goes too, and the next person gets a fresh one.
useAuthStore.subscribe((now, before) => {
  if (now.user?.id === before.user?.id) return;
  if (config?.key) putReportsAway(config.key);
  document.querySelectorAll("#tickets-widget, #tickets-script").forEach((el) => el.remove());
  delete (window as unknown as { Tickets?: TicketsApi }).Tickets;
});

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
    describe();
    // Another tab may be signed in as someone else ("Sign in as"), and they share the list
    window.addEventListener("focus", describe);
    return () => window.removeEventListener("focus", describe);
  }, [data]);
  useEffect(() => {
    if (!inIosApp() || !data?.key) return;
    const key = data.key;
    // The app sent a report, or found one gone: kept where the widget looks too
    return onAppAction("reports", (list) => {
      if (!Array.isArray(list)) return;
      describe();
      saveReports(key, list);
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
  }, [data, user?.id]);
  // Their details changed: keep it current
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
