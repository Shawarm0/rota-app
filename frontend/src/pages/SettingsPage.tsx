import { useForm } from "react-hook-form";
import { TopBar } from "../components/layout/TopBar";
import { Card, CardHeader } from "../components/ui/Card";
import { Avatar } from "../components/ui/Avatar";
import { LogOut } from "lucide-react";
import { roleLabel } from "../lib/navigation";
import { usePermissions } from "../hooks/usePermissions";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Badge } from "../components/ui/Badge";
import { useAuthStore } from "../stores/authStore";
import { useChangePassword } from "../hooks/useUsers";
import { useLogout } from "../hooks/useAuth";
import { usePushNotifications } from "../hooks/usePushNotifications";

interface PasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const changePassword = useChangePassword();
  const logoutMutation = useLogout();
  const { isAssistantManager } = usePermissions();
  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<PasswordForm>();

  const onSubmit = (data: PasswordForm) => {
    changePassword.mutate(
      { currentPassword: data.currentPassword, newPassword: data.newPassword },
      { onSuccess: () => reset() },
    );
  };

  return (
    <>
      <TopBar title="Settings" />
      <div className="flex max-w-[720px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <Card padding={false}>
          <div className="flex items-center gap-4 px-4 py-4 sm:px-5 sm:py-5">
            <Avatar firstName={user?.firstName} lastName={user?.lastName} size="lg" self className="!h-12 !w-12 !text-base" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold">{user?.firstName} {user?.lastName}</p>
              <p className="truncate text-sm text-fg-3">{user?.email}</p>
            </div>
            <Badge variant="blue">{roleLabel(user?.role, isAssistantManager)}</Badge>
          </div>
          {user?.location && (
            <div className="border-t border-line-soft px-4 py-3 text-[13px] text-fg-3 sm:px-5">
              Home store: <span className="font-medium text-fg">{user.location.name}</span>
            </div>
          )}
        </Card>

        <PushNotificationsCard />

        <Card padding={false}>
          <CardHeader title="Password" subtitle="At least 8 characters" />
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 px-4 pb-5 sm:px-5">
            <Input
              id="currentPassword"
              label="Current password"
              type="password"
              autoComplete="current-password"
              error={errors.currentPassword?.message}
              {...register("currentPassword", { required: "Required" })}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="newPassword"
                label="New password"
                type="password"
                autoComplete="new-password"
                error={errors.newPassword?.message}
                {...register("newPassword", { required: "Required", minLength: { value: 8, message: "Min 8 characters" } })}
              />
              <Input
                id="confirmPassword"
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                error={errors.confirmPassword?.message}
                {...register("confirmPassword", {
                  required: "Required",
                  validate: (v) => v === watch("newPassword") || "Passwords don't match",
                })}
              />
            </div>
            <Button type="submit" variant="dark" loading={changePassword.isPending}>
              Update password
            </Button>
          </form>
        </Card>

        <Card padding={false}>
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-[15px] font-semibold">Sign out</h2>
              <p className="text-[13px] text-fg-3">Sign out of Rota on this device.</p>
            </div>
            <Button variant="secondary" className="text-bad hover:bg-bad-soft" onClick={() => logoutMutation.mutate()}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}

function PushNotificationsCard() {
  const { state, busy, enable, disable } = usePushNotifications();

  return (
    <Card padding={false}>
      <CardHeader
        title="Phone notifications"
        subtitle="Alerts on this device when a rota is published, a shift needs cover, or a request you're involved in changes."
        actions={
          (state === "enabled" || state === "disabled") && (
            <Button variant={state === "enabled" ? "secondary" : "primary"} loading={busy} onClick={state === "enabled" ? disable : enable}>
              {state === "enabled" ? "Turn off" : "Turn on"}
            </Button>
          )
        }
      />
      <div className="px-4 pb-4 sm:px-5 empty:hidden">
      {state === "needs-install" && (
        <p className="text-[13px] text-fg-2">
          On iPhone, tap the <span className="font-medium">Share</span> button in Safari, choose{" "}
          <span className="font-medium">Add to Home Screen</span>, then open the app from your home screen and come back here.
        </p>
      )}
      {state === null && <p className="text-[13px] text-fg-3">Checking…</p>}
      {state === "unsupported" && (
        <p className="text-[13px] text-fg-2">This browser doesn't support notifications.</p>
      )}
      {state === "denied" && (
        <p className="text-[13px] text-fg-2">
          Notifications are blocked. Allow them for this app in your phone's settings, then reopen the app.
        </p>
      )}
      {state === "enabled" && <p className="text-[13px] font-medium text-ok">On for this device</p>}
      </div>
    </Card>
  );
}
