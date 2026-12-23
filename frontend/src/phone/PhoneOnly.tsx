import type { ReactNode } from "react";
import { Navigate, useParams, type Params } from "react-router-dom";
import { useIsDesktop } from "../hooks/useMediaQuery";

// A page only phones have (a shift, a request, one setting). On a wider screen the same link opens the
// desktop page it belongs to.
export function PhoneOnly({ children, desktop }: { children: ReactNode; desktop: string | ((params: Readonly<Params>) => string) }) {
  const params = useParams();
  if (!useIsDesktop()) return <>{children}</>;
  return <Navigate to={typeof desktop === "string" ? desktop : desktop(params)} replace />;
}
