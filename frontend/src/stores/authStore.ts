import { create } from "zustand";
import type { User } from "../types";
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
