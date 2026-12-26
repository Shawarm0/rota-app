// The reports sent from this device ("Your reports"). The Tickets widget keeps them in one list for the
// whole browser, whoever sent them, and each one opens the whole conversation. People share phones and
// computers, so that list only ever holds the reports of whoever is signed in: everyone else's are put
// away under their own id, and come back when they next sign in.

export interface StoredReport {
  token: string;
  number?: number;
  ref?: string;
  title: string;
}

// Where the widget looks (the same name as in its own code)
const listKey = (key: string) => `tickets:${key.slice(0, 10)}`;
// Whose reports are in that list
const ownerKey = (key: string) => `${listKey(key)}:owner`;
const awayKey = (key: string, userId: string) => `${listKey(key)}:for:${userId}`;

export function storedReports(key: string): StoredReport[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(listKey(key)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveReports(key: string, list: unknown[]) {
  try {
    localStorage.setItem(listKey(key), JSON.stringify(list.slice(0, 30)));
  } catch {
    // Storage full or blocked: the app still shows them until it closes
  }
}

// Empties the list, keeping it for the person it belongs to. A list from before Rota noted whose it was
// could be anyone's, so it just goes.
export function putReportsAway(key: string) {
  try {
    const owner = localStorage.getItem(ownerKey(key));
    const list = localStorage.getItem(listKey(key));
    // Emptied first: with no room to keep the copy, losing it beats showing it to someone else
    localStorage.removeItem(listKey(key));
    localStorage.removeItem(ownerKey(key));
    if (owner && list) localStorage.setItem(awayKey(key, owner), list);
  } catch {
    // Storage full or blocked
  }
}

// Makes the list this person's
export function showReportsOf(key: string, userId: string) {
  try {
    if (localStorage.getItem(ownerKey(key)) === userId) return;
    putReportsAway(key);
    const mine = localStorage.getItem(awayKey(key, userId));
    localStorage.removeItem(awayKey(key, userId));
    localStorage.setItem(ownerKey(key), userId);
    if (mine) localStorage.setItem(listKey(key), mine);
  } catch {
    // Storage full or blocked
  }
}
