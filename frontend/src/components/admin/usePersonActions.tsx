import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../ui/Toast";
import { confirmAction } from "../../lib/confirm";
import { useDeleteUser, useDisableUser, useEnableUser, useSignOutEverywhere } from "../../hooks/useUsers";
import { useBusinesses } from "../../hooks/useBusinesses";
import { useRestore, useTurnOffTwoStepFor } from "../../hooks/useAdminTools";
import { useSignInAs } from "../../hooks/useAdmin";
import { usePhotoMap, useRemovePhotoFor } from "../../hooks/usePhotos";
import { ChangeRoleModal, EditPersonModal, SetPasswordModal, type PersonBasics, type PersonLike } from "./AdminDialogs";
import { MessageModal, type MessageTo } from "./PeopleDialogs";
import { MessageSquare, Trash2, KeyRound, Pencil, LogOut, UserX, UserCheck, Eye, LogIn, BadgeCheck, ImageOff, ShieldOff } from "lucide-react";
import { term } from "../../lib/terms";

// Everything an admin can do to a person, as menu items plus the dialogs they open.
// Used by the people list, a business's page and a person's page.
export function usePersonActions() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: businesses } = useBusinesses();
  const deleteUser = useDeleteUser();
  const disableUser = useDisableUser();
  const enableUser = useEnableUser();
  const signOut = useSignOutEverywhere();
  const restore = useRestore();
  const twoStepOff = useTurnOffTwoStepFor();
  const signInAs = useSignInAs();
  const photos = usePhotoMap();
  const removePhoto = useRemovePhotoFor();
  const [passwordFor, setPasswordFor] = useState<PersonLike | null>(null);
  const [editing, setEditing] = useState<PersonLike | null>(null);
  const [roleFor, setRoleFor] = useState<PersonLike | null>(null);
  const [message, setMessage] = useState<MessageTo | null>(null);
  const [onPasswordSet, setOnPasswordSet] = useState<{ fn?: (p: PersonBasics) => void }>({});

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["businesses"] });
  };
  const reactivate = (u: PersonLike) => enableUser.mutate(u.id, { onSuccess: refresh });
  // Easy to undo, so no confirm: they're signed out at once and can't sign back in
  const deactivate = (u: PersonLike) =>
    disableUser.mutate(u.id, {
      onSuccess: () => {
        refresh();
        toast(`${u.firstName} ${u.lastName} deactivated`, "info", { action: { label: "Undo", onClick: () => reactivate(u) } });
      },
      onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't deactivate them", "error"),
    });
  const signOutEverywhere = (u: PersonLike) =>
    confirmAction({
      title: `Sign ${u.firstName} out of every device?`,
      body: "Every phone and computer they're signed in on stops working straight away and goes back to the sign-in page, usually within a minute. Their password doesn't change.",
      confirmLabel: "Sign out",
    }).then(
      (ok) =>
        ok &&
        signOut.mutate(u.id, {
          onSuccess: ({ sessions }) => {
            refresh();
            toast(sessions ? `${u.firstName} signed out of ${sessions} ${sessions === 1 ? "device" : "devices"}` : `${u.firstName} signed out everywhere`, "success");
          },
        }),
    );
  const remove = (u: PersonLike, after?: () => void) =>
    confirmAction({
      title: `Delete ${u.firstName} ${u.lastName}?`,
      body: "They're signed out and their coming shifts open up for others. They stay in the bin for 30 days in case you change your mind.",
      confirmLabel: "Delete",
    }).then(
      (ok) =>
        ok &&
        deleteUser.mutate(u.id, {
          onSuccess: () => {
            refresh();
            toast(`${u.firstName} ${u.lastName} is in the bin for 30 days`, "info", { action: { label: "Undo", onClick: () => restore.mutate({ kind: "people", id: u.id }) } });
            after?.();
          },
        }),
    );

  const items = (u: PersonLike, opts: { view?: boolean; afterDelete?: () => void } = {}) => {
    const admin = u.role === "SYSTEM_ADMIN";
    const active = u.active !== false;
    return [
      { label: "View everything", icon: Eye, onSelect: () => navigate(`/admin/people/${u.id}`), hidden: opts.view === false || admin },
      { label: "Sign in as them", icon: LogIn, onSelect: () => signInAs.mutate(u.id), hidden: admin || !active },
      { label: "Send a message", icon: MessageSquare, onSelect: () => setMessage({ ids: [u.id], name: `${u.firstName} ${u.lastName}` }), hidden: admin || !active },
      { label: "Edit details", icon: Pencil, onSelect: () => setEditing(u), hidden: admin },
      { label: `Change role or ${term.store}`, icon: BadgeCheck, onSelect: () => setRoleFor(u), hidden: admin },
      { label: "Reset password", icon: KeyRound, onSelect: () => setPasswordFor(u) },
      {
        label: "Turn off two-step sign-in",
        icon: ShieldOff,
        hidden: !admin,
        onSelect: () =>
          confirmAction({
            title: `Turn off two-step sign-in for ${u.firstName}?`,
            body: "For when they've lost their phone and their recovery codes. Make sure it's really them asking.",
            confirmLabel: "Turn off",
          }).then((ok) => ok && twoStepOff.mutate(u.id)),
      },
      { label: "Sign out of every device", icon: LogOut, onSelect: () => signOutEverywhere(u) },
      {
        label: "Remove profile picture",
        icon: ImageOff,
        hidden: !photos.has(u.id),
        onSelect: () =>
          confirmAction({
            title: `Remove ${u.firstName}'s profile picture?`,
            body: `Their initials show instead. ${u.firstName} is told, and can add a different one.`,
            confirmLabel: "Remove picture",
          }).then((ok) => ok && removePhoto.mutate(u.id)),
      },
      { label: "Deactivate", icon: UserX, onSelect: () => deactivate(u), danger: true, hidden: !active },
      { label: "Reactivate", icon: UserCheck, onSelect: () => reactivate(u), hidden: active },
      { label: "Delete", icon: Trash2, onSelect: () => remove(u, opts.afterDelete), danger: true, hidden: admin },
    ];
  };

  const storesFor = (p: PersonLike | null) => businesses?.find((b) => b.id === p?.businessId)?.locations ?? [];
  const dialogs = (
    <>
      <SetPasswordModal
        person={passwordFor}
        onClose={() => setPasswordFor(null)}
        onDone={(p) => {
          refresh();
          onPasswordSet.fn?.(p);
        }}
      />
      <MessageModal to={message} onClose={() => setMessage(null)} />
      <EditPersonModal person={editing} onClose={() => setEditing(null)} />
      <ChangeRoleModal person={roleFor} stores={storesFor(roleFor)} onClose={() => setRoleFor(null)} />
    </>
  );

  return {
    items,
    dialogs,
    signInAs: (u: PersonLike) => signInAs.mutate(u.id),
    signingIn: signInAs.isPending,
    // Opens "Reset password"; `then` runs once it's set (e.g. to clear a password request)
    resetPassword: (u: PersonLike, then?: (p: PersonBasics) => void) => {
      setOnPasswordSet({ fn: then });
      setPasswordFor(u);
    },
    changeRole: setRoleFor,
    edit: setEditing,
  };
}
