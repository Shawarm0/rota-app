import { create } from "zustand";
import type { User } from "../types";
import { forgetOffline } from "../lib/offlineCache";
import { endSignInAs, isSignedInAs, saveSignInAsUser, signedInAs } from "../lib/signInAs";

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  setAuth: (user: User, accessToken: string, refreshToken: string) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
  hydrate: () => void;
}

// Read the saved session before the first render, so opening a link (or refreshing) on any page
// lands on that page instead of bouncing through sign-in to home
function savedSession() {
  // A tab a system admin opened with "Sign in as" uses that person's session, kept in this tab only
  if (signedInAs) return { user: signedInAs.user, accessToken: signedInAs.accessToken, refreshToken: null, isAuthenticated: true };
  try {
    const accessToken = localStorage.getItem("accessToken");
    const refreshToken = localStorage.getItem("refreshToken");
    const userStr = localStorage.getItem("user");
    if (accessToken && refreshToken && userStr) {
      return { user: JSON.parse(userStr) as User, accessToken, refreshToken, isAuthenticated: true };
    }
  } catch {
    // Unreadable storage: start signed out
  }
  return { user: null, accessToken: null, refreshToken: null, isAuthenticated: false };
}

export const useAuthStore = create<AuthState>((set) => ({
  ...savedSession(),

  setAuth: (user, accessToken, refreshToken) => {
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("refreshToken", refreshToken);
    localStorage.setItem("user", JSON.stringify(user));
    set({ user, accessToken, refreshToken, isAuthenticated: true });
  },

  setTokens: (accessToken, refreshToken) => {
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("refreshToken", refreshToken);
    set({ accessToken, refreshToken });
  },

  setUser: (user) => {
    if (isSignedInAs()) saveSignInAsUser(user);
    else localStorage.setItem("user", JSON.stringify(user));
    set({ user });
  },

  logout: () => {
    // Signing out of a "Sign in as" tab goes back to the admin; the admin's own sign-in is untouched
    if (isSignedInAs()) return endSignInAs();
    forgetOffline();
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
    localStorage.removeItem("user");
    set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false });
  },

  hydrate: () => {
    if (isSignedInAs()) return;
    const accessToken = localStorage.getItem("accessToken");
    const refreshToken = localStorage.getItem("refreshToken");
    const userStr = localStorage.getItem("user");
    if (accessToken && refreshToken && userStr) {
      try {
        const user = JSON.parse(userStr) as User;
        set({ user, accessToken, refreshToken, isAuthenticated: true });
      } catch {
        localStorage.clear();
      }
    }
  },
}));

// The tokens every tab shares, which may be newer than this tab's copy
export function savedTokens() {
  return { accessToken: localStorage.getItem("accessToken"), refreshToken: localStorage.getItem("refreshToken") };
}

function savedUserId(): string | undefined {
  try {
    return JSON.parse(localStorage.getItem("user") ?? "null")?.id;
  } catch {
    return undefined;
  }
}

// Keeps this tab in step when another tab refreshes its tokens, signs in or signs out
export function watchOtherTabs() {
  // A "Sign in as" tab has its own session, not the saved one
  if (signedInAs) return;
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && !["accessToken", "refreshToken", "user"].includes(e.key)) return;
    const { user, hydrate } = useAuthStore.getState();
    if (savedUserId() !== user?.id) window.location.reload();
    else hydrate();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
