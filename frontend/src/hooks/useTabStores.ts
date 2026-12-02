import { useCallback, useMemo } from "react";
import { useAuthStore } from "../stores/authStore";
import { LOCK_TTL, useStoreViewState } from "../lib/storeView";

// Which stores this tab may work on. A tab opened for one store works only on that store, and a store
// open in its own tab can't be changed from any other tab until that tab closes.
export function useTabStores() {
  const userId = useAuthStore((s) => s.user?.id ?? "");
  const tabId = useStoreViewState((s) => s.tabId);
  const locks = useStoreViewState((s) => s.locks);
  const lockedState = useStoreViewState((s) => s.locked);

  // Stores other tabs are locked to (theirs while they're open)
  const lockedElsewhere = useMemo(() => {
    const now = Date.now();
    return new Set(
      Object.entries(locks)
        .filter(([, l]) => l.userId === userId && l.tabId !== tabId && now - l.at < LOCK_TTL)
        .map(([id]) => id),
    );
  }, [locks, tabId, userId]);
  const lockedHere = lockedState && lockedState.userId === userId ? lockedState.storeId : null;

  // A store this tab may change. Things with no store belong to every store, so not to a one-store tab.
  const allowsId = useCallback(
    (id: string | null | undefined) => (lockedHere ? id === lockedHere : !id || !lockedElsewhere.has(id)),
    [lockedHere, lockedElsewhere],
  );
  return { userId, lockedHere, lockedElsewhere, allowsId, restricted: !!lockedHere || lockedElsewhere.size > 0 };
}
