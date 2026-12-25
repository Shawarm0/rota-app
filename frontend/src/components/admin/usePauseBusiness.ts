import { CirclePause, CirclePlay } from "lucide-react";
import type { MenuItem } from "../ui/Menu";
import { useSetPaused } from "../../hooks/useAdmin";
import { confirmAction } from "../../lib/confirm";

interface Pausable {
  id: string;
  name: string;
  pausedAt: string | null;
}

// Stopping everyone in a business signing in, and letting them back
export function usePauseBusiness() {
  const setPaused = useSetPaused();
  const toggle = (b: Pausable) => {
    if (b.pausedAt) return setPaused.mutate({ id: b.id, paused: false });
    confirmAction({
      title: `Pause ${b.name}?`,
      body: "No one in it can use Rota until you resume it, starting now. Nothing is deleted, and you can still open it as the owner.",
      confirmLabel: "Pause",
    }).then((ok) => ok && setPaused.mutate({ id: b.id, paused: true }));
  };
  const item = (b: Pausable): MenuItem => (b.pausedAt ? { label: "Resume", icon: CirclePlay, onSelect: () => toggle(b) } : { label: "Pause", icon: CirclePause, onSelect: () => toggle(b) });
  return { toggle, item };
}
