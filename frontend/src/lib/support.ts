import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import client from "../api/client";
import { useAuthStore } from "../stores/authStore";
import { roleLabel } from "./navigation";

// "Report a problem": the Tickets widget, loaded only when the server has a Tickets site set
// (TICKETS_URL and TICKETS_KEY). No floating button: it opens from the sidebar, the phone's More
// menu, Settings and search.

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

// Tells the widget who's reporting and where, so tickets arrive with it
function describe() {
  const user = useAuthStore.getState().user;
  const t = tickets();
  if (!t || !user) return;
  t.identify({ id: user.id, name: `${user.firstName} ${user.lastName}`, email: user.email });
  t.setContext({
    role: roleLabel(user.role, !!user.isAssistantManager),
    business: user.business?.name ?? null,
    store: user.location?.name ?? null,
  });
}

// Loads the widget once, after sign-in
export function useSupportWidget() {
  const { data } = useSupportConfig();
  const user = useAuthStore((s) => s.user);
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
    window.addEventListener("tickets:ready", describe, { once: true });
    document.body.append(s);
  }, [data]);
  // Signed in as someone else (or details changed): keep it current
  useEffect(() => {
    describe();
  }, [user?.id, user?.firstName, user?.lastName, user?.email, user?.location?.name]);
}

export function openSupport() {
  describe();
  tickets()?.open();
}
