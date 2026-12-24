import { useMutation } from "@tanstack/react-query";
import { useAuthStore } from "../stores/authStore";
import * as userApi from "../api/user.api";
import { toast } from "../components/ui/Toast";
import type { NavLayout } from "../types";

// The signed-in person's sidebar layout, saved to their account (so it follows them to other devices)
export function useNavLayout() {
  const layout = useAuthStore((s) => s.user?.navLayout ?? null);
  const setUser = useAuthStore((s) => s.setUser);
  const save = useMutation({
    // One at a time, so a quick run of changes ends on the last one
    scope: { id: "nav-layout" },
    mutationFn: (navLayout: NavLayout | null) => userApi.updateProfile({ navLayout }),
    onMutate: (navLayout) => {
      const before = useAuthStore.getState().user?.navLayout ?? null;
      setUser({ ...useAuthStore.getState().user!, navLayout });
      return { before };
    },
    onError: (_err, _layout, ctx) => {
      setUser({ ...useAuthStore.getState().user!, navLayout: ctx?.before ?? null });
      toast("Couldn't save your sidebar", "error");
    },
  });
  return { layout, save: (next: NavLayout | null) => save.mutate(next) };
}
