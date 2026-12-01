import { create } from "zustand";

export type ThemeChoice = "light" | "dark" | "system";

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem("theme");
    if (v === "dark" || v === "system" || v === "light") return v;
  } catch {
    // Storage unavailable: light it is
  }
  return "light";
}

const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const resolve = (t: ThemeChoice) => (t === "system" ? (media?.matches ? "dark" : "light") : t);

function apply(t: ThemeChoice) {
  const dark = resolve(t) === "dark";
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e1014" : "#f4f5f7");
}

interface ThemeState {
  choice: ThemeChoice;
  // Bumps when the look changes, so screens with computed colours redraw
  version: number;
  setChoice: (t: ThemeChoice) => void;
}

export const useTheme = create<ThemeState>((set, get) => ({
  choice: read(),
  version: 0,
  setChoice: (choice) => {
    try {
      localStorage.setItem("theme", choice);
    } catch {
      // Not remembered; still applies now
    }
    apply(choice);
    set({ choice, version: get().version + 1 });
  },
}));

// Light unless they chose otherwise; "Match device" follows the phone or computer
export function initTheme() {
  apply(useTheme.getState().choice);
  media?.addEventListener("change", () => {
    if (useTheme.getState().choice === "system") {
      apply("system");
      useTheme.setState((s) => ({ version: s.version + 1 }));
    }
  });
}

export const isDark = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
