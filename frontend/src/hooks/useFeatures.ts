import { useCallback } from "react";
import { useAuthStore } from "../stores/authStore";
import type { Feature } from "../lib/features";

// What the signed-in person's business has on its plan: has("ROLES"), or any of several
export function useFeatures() {
  const isAdmin = useAuthStore((s) => s.user?.role === "SYSTEM_ADMIN");
  const features = useAuthStore((s) => s.user?.business?.features);
  // A sign-in saved before plans existed doesn't say yet; it catches up as soon as the app loads
  const has = useCallback((...anyOf: Feature[]) => isAdmin || !features || anyOf.some((f) => features.includes(f)), [isAdmin, features]);
  return { has };
}
