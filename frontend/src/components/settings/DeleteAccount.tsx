import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, CircleHelp, ShieldCheck, Trash2 } from "lucide-react";
import clsx from "clsx";
import { Card, CardHeader } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { PasswordField } from "../ui/PasswordField";
import { toast } from "../ui/Toast";
import { BigButton, FieldRow, Group, PhonePage, type BackTo } from "../../phone/ui";
import * as userApi from "../../api/user.api";
import { useAuthStore } from "../../stores/authStore";
import { inIosApp, unlinkIosApp } from "../../lib/iosApp";
import { disablePush } from "../../lib/push";
import { isSignedInAs } from "../../lib/signInAs";
import { normaliseName } from "../../lib/adminFormat";
import { term } from "../../lib/terms";

function useAccountDeletionInfo(enabled = true) {
  return useQuery({ queryKey: ["account-deletion"], queryFn: userApi.accountDeletionInfo, enabled, staleTime: 0 });
}

// Deleting your own account, after typing your password. A business's only owner deletes the
// business with it, so they also type its name. Afterwards this device is signed out.
function useDeleteAccount() {
  const { data: info, isLoading } = useAccountDeletionInfo();
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const logout = useAuthStore((s) => s.logout);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const signedInAs = isSignedInAs();

  const remove = useMutation({
    mutationFn: () => userApi.deleteOwnAccount({ password, ...(info?.closesBusiness && { businessName: typed.trim() }) }),
    onSuccess: async ({ closedBusiness }) => {
      // The server has already forgotten this device; this just stops it asking
      if (inIosApp()) await unlinkIosApp();
      else await disablePush().catch(() => {});
      queryClient.clear();
      logout();
      navigate("/login", { replace: true });
      toast(closedBusiness ? "Your account and business have been deleted" : "Your account has been deleted", "success");
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't delete your account", "error"),
  });

  // Why this person can't delete here, if they can't
  const blocked =
    isLoading || !info
      ? "Loading…"
      : !info.allowed
        ? "System admin accounts can't be deleted from the app."
        : signedInAs
          ? "You're signed in as this person, so you can't delete their account. Only they can."
          : null;
  const closesBusiness = !!info?.closesBusiness;
  const business = info?.businessName ?? "your business";
  const ready = !blocked && !!password && (!closesBusiness || normaliseName(typed) === normaliseName(business));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (ready) remove.mutate();
  };
  const action = closesBusiness ? `Delete my account and ${business}` : "Delete my account";
  return { info, blocked, closesBusiness, business, password, setPassword, typed, setTyped, ready, remove, submit, action };
}

type Deletion = ReturnType<typeof useDeleteAccount>;

// What goes, in the person's own words; the red version when the business goes too
function WhatGoes({ d, phone }: { d: Deletion; phone?: boolean }) {
  const text = phone ? "text-[15px] leading-[21px]" : "text-[14px] leading-[20px]";
  if (d.closesBusiness) {
    const others = d.info?.otherPeople ?? 0;
    return (
      <div className={clsx("border border-bad/25 bg-bad-soft text-bad", text, phone ? "mb-6 rounded-card px-4 py-3" : "rounded-lg px-3.5 py-3")}>
        <p className="font-semibold">You're the only owner of {d.business}, so it's deleted too.</p>
        <p className="mt-1">
          Its {term.stores}, rotas, shifts, holidays and timesheets go, and so do the accounts of the{" "}
          {others === 1 ? "1 other person" : `${others} other people`} in it. This can't be undone.
        </p>
      </div>
    );
  }
  return (
    <div className={clsx("text-fg-2", text, phone && "mb-6 px-4")}>
      <p>
        This deletes your account straight away: your profile, photo, availability, pay rates, holidays, swap requests,
        clocked hours and notifications.
      </p>
      <p className="mt-2">Your shifts stay on the rota as open shifts, and your manager is told so someone else can pick them up. This can't be undone.</p>
    </div>
  );
}

// Desktop: the form inside Settings' dialog
export function DeleteAccountForm({ onCancel }: { onCancel?: () => void }) {
  const d = useDeleteAccount();
  if (d.blocked) return <p className="text-[14px] text-fg-2">{d.blocked}</p>;
  return (
    <form onSubmit={d.submit} className="flex flex-col gap-4">
      <WhatGoes d={d} />
      {d.closesBusiness && (
        <Input id="deleteBusinessName" label={`Type ${d.business} to confirm`} autoComplete="off" value={d.typed} onChange={(e) => d.setTyped(e.target.value)} />
      )}
      <PasswordField id="deletePassword" label="Your password" autoComplete="current-password" value={d.password} onChange={(e) => d.setPassword(e.target.value)} />
      <div className="flex justify-end gap-2.5 border-t border-line pt-4">
        {onCancel && (
          <Button variant="secondary" type="button" onClick={onCancel} disabled={d.remove.isPending}>
            Cancel
          </Button>
        )}
        <Button variant="danger" type="submit" disabled={!d.ready} loading={d.remove.isPending}>
          <Trash2 className="mr-1.5 h-4 w-4" /> {d.action}
        </Button>
      </div>
    </form>
  );
}

// Phone: Settings › Delete account, built from the phone's lists like the other settings pages
export function PhoneDeleteAccount({ back }: { back: BackTo }) {
  const d = useDeleteAccount();
  return (
    <PhonePage title="Delete account" large={false} back={back}>
      {d.blocked ? (
        <p className="px-4 text-[15px] text-fg-3">{d.blocked}</p>
      ) : (
        <form onSubmit={d.submit}>
          <WhatGoes d={d} phone />
          {d.closesBusiness && (
            <Group header={`Type ${d.business} to confirm`}>
              <FieldRow label="Business" value={d.typed} onChange={d.setTyped} placeholder={d.business} autoComplete="off" />
            </Group>
          )}
          <Group>
            <FieldRow label="Password" type="password" value={d.password} onChange={d.setPassword} placeholder="Your password" autoComplete="current-password" />
          </Group>
          <div className="flex flex-col">
            <BigButton type="submit" tone="danger" disabled={!d.ready} loading={d.remove.isPending}>
              {d.action}
            </BigButton>
          </div>
        </form>
      )}
    </PhonePage>
  );
}

// Desktop settings: the privacy policy, help, and deleting your account
export function PrivacyCard() {
  const user = useAuthStore((s) => s.user);
  const [deleting, setDeleting] = useState(false);
  const canDelete = user?.role !== "SYSTEM_ADMIN";
  const link = "flex h-11 items-center gap-3 px-4 text-[14px] font-medium text-fg hover:bg-line-soft sm:px-5";
  return (
    <Card padding={false} id="privacy" className="scroll-mt-6">
      <CardHeader title="Privacy and your account" subtitle="How Rota uses your information, where to get help, and deleting your account." />
      <div className="divide-y divide-line-soft border-t border-line-soft">
        <Link to="/privacy" target="_blank" className={link}>
          <ShieldCheck className="h-4 w-4 text-fg-3" /> <span className="flex-1">Privacy policy</span> <ChevronRight className="h-4 w-4 text-fg-3" />
        </Link>
        <Link to="/support" target="_blank" className={link}>
          <CircleHelp className="h-4 w-4 text-fg-3" /> <span className="flex-1">Help and support</span> <ChevronRight className="h-4 w-4 text-fg-3" />
        </Link>
      </div>
      {canDelete && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-4 sm:px-5">
          <div>
            <h3 className="text-[14px] font-semibold">Delete your account</h3>
            <p className="text-[13px] text-fg-3">Permanently deletes your Rota account and what's kept about you.</p>
          </div>
          <Button variant="secondary" className="text-bad hover:bg-bad-soft" onClick={() => setDeleting(true)}>
            <Trash2 className="h-4 w-4" /> Delete account
          </Button>
        </div>
      )}
      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete your account">
        {deleting && <DeleteAccountForm onCancel={() => setDeleting(false)} />}
      </Modal>
    </Card>
  );
}
