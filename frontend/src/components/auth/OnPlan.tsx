import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useFeatures } from "../../hooks/useFeatures";
import type { Feature } from "../../lib/features";

// A page only for businesses with the feature on their plan; anyone else goes home
export function OnPlan({ feature, children }: { feature: Feature; children: ReactNode }) {
  return useFeatures().has(feature) ? <>{children}</> : <Navigate to="/" replace />;
}
