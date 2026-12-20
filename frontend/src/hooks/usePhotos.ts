import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as photoApi from "../api/photo.api";
import { useAuthStore } from "../stores/authStore";
import { toast } from "../components/ui/Toast";

const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback;

// Who has a profile picture (userId → link). One small list, shared by every avatar.
export function usePhotoMap() {
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const { data } = useQuery({ queryKey: ["photos"], queryFn: photoApi.list, enabled: signedIn, staleTime: 5 * 60_000 });
  return useMemo(() => new Map((data ?? []).map((p) => [p.userId, photoApi.photoUrl(p.key)])), [data]);
}

export function useSetMyPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: photoApi.setMine,
    onSuccess: (saved) => {
      qc.setQueryData<{ userId: string; key: string }[]>(["photos"], (old) => [...(old ?? []).filter((p) => p.userId !== saved.userId), saved]);
      toast("Profile picture saved", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't save your picture"), "error"),
  });
}

export function useRemoveMyPhoto() {
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user?.id);
  return useMutation({
    mutationFn: photoApi.removeMine,
    onSuccess: () => {
      qc.setQueryData<{ userId: string; key: string }[]>(["photos"], (old) => (old ?? []).filter((p) => p.userId !== me));
      toast("Profile picture removed", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't remove your picture"), "error"),
  });
}

export function useRemovePhotoFor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: photoApi.removeFor,
    onSuccess: (_r, userId) => {
      qc.setQueryData<{ userId: string; key: string }[]>(["photos"], (old) => (old ?? []).filter((p) => p.userId !== userId));
      toast("Profile picture removed. They've been told.", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't remove the picture"), "error"),
  });
}
