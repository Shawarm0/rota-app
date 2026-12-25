import { useSyncExternalStore } from "react";
import { CloudOff } from "lucide-react";
import { isConnected, onConnectionChange } from "../lib/connection";

// Rota can't be reached: said quietly just above the tab bar, for as long as it lasts
export function OfflineNote() {
  if (useSyncExternalStore(onConnectionChange, isConnected)) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--phone-tabbar,80px)+10px)] z-30 flex justify-center px-6 md:hidden">
      <p className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-white shadow-pop animate-sheet-in">
        <CloudOff className="h-4 w-4 flex-shrink-0 text-warn-light" /> No connection. This may be out of date.
      </p>
    </div>
  );
}
