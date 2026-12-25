import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as authApi from "../api/auth.api";
import { useAuthStore } from "../stores/authStore";
import { useNavigate } from "react-router-dom";
import { toast } from "../components/ui/Toast";
import { disablePush } from "../lib/push";
import { inIosApp, unlinkIosApp } from "../lib/iosApp";
import { isSignedInAs } from "../lib/signInAs";

export function useLogin() {
  const setAuth = useAuthStore((s) => s.setAuth);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    // With a ticket, the second step: the code from their authenticator app
    mutationFn: (input: { email: string; password: string } | { ticket: string; code: string }) => ("ticket" in input ? authApi.loginWithCode(input.ticket, input.code) : authApi.login(input.email, input.password)),
    onSuccess: (data) => {
      // The sign-in page asks for their code next
      if ("needsCode" in data) return;
      queryClient.clear();
      setAuth(data.user, data.accessToken, data.refreshToken);
      // Home sends each person to their own start page
      navigate("/");
    },
    onError: (err: any) => {
      toast(err.response?.data?.error?.message || "Couldn't sign in. Check your connection and try again.", "error");
    },
  });
}

export function useLogout() {
  const { refreshToken, logout } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      // A "Sign in as" tab just ends; this device's notifications belong to the admin
      if (isSignedInAs()) return;
      // Stop this device receiving the signed-out user's notifications. In the iOS app that's signing
      // the phone out, which leaves notifications on for whoever signs in next.
      if (inIosApp()) await unlinkIosApp();
      else await disablePush().catch(() => {});
      if (refreshToken) await authApi.logout(refreshToken);
    },
    onSettled: () => {
      queryClient.clear();
      logout();
      navigate("/login");
    },
  });
}
