import { useParams } from "react-router-dom";
import { Bell, Building2, CalendarDays, CalendarRange, Check, CircleHelp, KeyRound, LifeBuoy, Moon, ShieldCheck, Smartphone } from "lucide-react";
import clsx from "clsx";
import { PhonePage, Group, Row } from "./ui";
import { Avatar } from "../components/ui/Avatar";
import { Switch } from "../components/ui/Switch";
import { IphoneAppCard } from "../components/settings/IphoneAppCard";
import { PhoneTwoStep } from "../components/settings/TwoStep";
import { ALERTS } from "../pages/SettingsPage";
import { PhoneBusiness, PhoneCalendarFeed, PhonePassword, PhoneProfile, PhoneRotaLength } from "./SettingsSections";
import { PhoneDeleteAccount } from "../components/settings/DeleteAccount";
import { useMutation } from "@tanstack/react-query";
import { toast } from "../components/ui/Toast";
import { confirmAction } from "../lib/confirm";
import { roleLabel } from "../lib/navigation";
import { useTheme, type ThemeChoice } from "../lib/theme";
import { inIosApp } from "../lib/iosApp";
import { openSupport, useSupportConfig } from "../lib/support";
import { usePermissions } from "../hooks/usePermissions";
import { useAuthStore } from "../stores/authStore";
import { useLogout } from "../hooks/useAuth";
import { usePushNotifications } from "../hooks/usePushNotifications";
import * as userApi from "../api/user.api";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match device" },
];

function useAccess() {
  const user = useAuthStore((s) => s.user);
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const isOwner = user?.role === "OWNER";
  return { user, isSystemAdmin, isOwner, setsRotas: isOwner || user?.role === "MANAGER" };
}

// Settings as a list, as on iPhone: you, then a row for each setting, each opening its own page
export function PhoneSettings() {
  const { user, isSystemAdmin, isOwner, setsRotas } = useAccess();
  const { isAssistantManager } = usePermissions();
  const theme = useTheme((s) => s.choice);
  const logout = useLogout();
  const { data: support } = useSupportConfig();
  const logOut = async () => {
    const ok = await confirmAction({ title: "Log out of Rota?", body: "You'll need your email and password to sign in again.", confirmLabel: "Log out", tone: "default" });
    if (ok) logout.mutate();
  };

  return (
    <PhonePage title="Settings">
      {user && (
        <Group>
          <Row
            to="/settings/profile"
            leading={<Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} size="lg" self className="!h-14 !w-14 text-lg" />}
            title={<span className="text-[19px] font-semibold">{`${user.firstName} ${user.lastName}`}</span>}
            subtitle={`${roleLabel(user.role, isAssistantManager)}${user.location ? ` · ${user.location.name}` : ""}`}
          />
        </Group>
      )}
      {!isSystemAdmin && (
        <Group>
          <Row icon={Bell} to="/settings/notifications" title="Notifications" />
          {inIosApp() && <Row icon={Smartphone} to="/settings/iphone" title="This iPhone" />}
          <Row icon={CalendarDays} to="/settings/calendar" title="Calendar feed" value={user?.calendarToken ? "On" : "Off"} />
        </Group>
      )}
      {(isOwner || setsRotas) && (
        <Group>
          {isOwner && <Row icon={Building2} to="/settings/business" title="Your business" />}
          {setsRotas && <Row icon={CalendarRange} to="/settings/rotas" title="Rota length" />}
        </Group>
      )}
      <Group>
        <Row icon={Moon} to="/settings/appearance" title="Appearance" value={THEMES.find((t) => t.value === theme)?.label} />
        <Row icon={KeyRound} to="/settings/password" title="Password" />
        {isSystemAdmin && <Row icon={Smartphone} to="/settings/two-step" title="Two-step sign-in" value={user?.twoStep?.on ? "On" : "Off"} />}
      </Group>
      <Group>
        {support?.enabled && <Row icon={LifeBuoy} title="Report a problem" onClick={openSupport} chevron />}
        <Row icon={CircleHelp} to="/support" title="Help and support" />
        <Row icon={ShieldCheck} to="/privacy" title="Privacy policy" />
      </Group>
      <Group>
        <Row title="Log out" tone="danger" center onClick={logOut} />
      </Group>
      {!isSystemAdmin && (
        <Group>
          <Row title="Delete account" tone="danger" center to="/settings/delete-account" />
        </Group>
      )}
    </PhonePage>
  );
}

const TITLES: Record<string, string> = {
  profile: "Profile",
  notifications: "Notifications",
  iphone: "This iPhone",
  calendar: "Calendar feed",
  business: "Your business",
  rotas: "Rota length",
  appearance: "Appearance",
  password: "Password",
  "two-step": "Two-step sign-in",
  "delete-account": "Delete account",
};

// One setting's own page
export function PhoneSettingsSection() {
  const { section = "" } = useParams();
  const { isSystemAdmin, isOwner, setsRotas } = useAccess();
  const allowed =
    section in TITLES &&
    !(isSystemAdmin && (section === "notifications" || section === "calendar" || section === "iphone" || section === "delete-account")) &&
    (section !== "business" || isOwner) &&
    (section !== "two-step" || isSystemAdmin) &&
    (section !== "rotas" || setsRotas) &&
    (section !== "iphone" || inIosApp());
  const back = { to: "/settings", label: "Settings" };
  // Pages with their own Save or layout
  if (allowed && section === "profile") return <PhoneProfile back={back} />;
  if (allowed && section === "two-step") return <PhoneTwoStep back={back} />;
  if (allowed && section === "password") return <PhonePassword back={back} />;
  if (allowed && section === "calendar") return <PhoneCalendarFeed back={back} />;
  if (allowed && section === "business") return <PhoneBusiness back={back} />;
  if (allowed && section === "rotas") return <PhoneRotaLength back={back} isOwner={isOwner} />;
  if (allowed && section === "delete-account") return <PhoneDeleteAccount back={back} />;
  return (
    <PhonePage title={TITLES[section] ?? "Settings"} large={false} back={back}>
      {!allowed ? (
        <p className="px-1 text-[15px] text-fg-3">This setting isn't available.</p>
      ) : section === "notifications" ? (
        <NotificationSettings />
      ) : section === "appearance" ? (
        <AppearanceSettings />
      ) : (
        <IphoneAppCard phone />
      )}
    </PhonePage>
  );
}

function AppearanceSettings() {
  const choice = useTheme((s) => s.choice);
  const setChoice = useTheme((s) => s.setChoice);
  return (
    <Group footer="Dark is easier on the eyes at night. Match device follows your phone's setting.">
      {THEMES.map((t) => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={choice === t.value}
          onClick={() => setChoice(t.value)}
          className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-line-soft"
        >
          <span className="flex-1 text-[16px]">{t.label}</span>
          <Check className={clsx("h-5 w-5 text-iris", choice !== t.value && "invisible")} strokeWidth={2.4} />
        </button>
      ))}
    </Group>
  );
}

// Alerts on this phone, then which kinds; each switch saves as it's flipped
function NotificationSettings() {
  const { state, busy, enable, disable } = usePushNotifications();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const { canManageStaff } = usePermissions();
  const muted = new Set(user?.mutedAlerts ?? []);
  const save = useMutation({
    mutationFn: (mutedAlerts: string[]) => userApi.updateProfile({ mutedAlerts }),
    onMutate: (mutedAlerts) => setUser({ ...useAuthStore.getState().user!, mutedAlerts }),
    onError: () => toast("Couldn't save that setting", "error"),
  });
  const toggle = (key: string, on: boolean) => save.mutate(on ? [...muted].filter((k) => k !== key) : [...muted, key]);

  const footer =
    state === "needs-install"
      ? "On iPhone, tap Share in Safari, choose Add to Home Screen, then open Rota from your home screen and come back here."
      : state === "denied"
        ? "Notifications are blocked. Allow them for Rota in your phone's Settings, then reopen the app."
        : state === "unsupported"
          ? "This browser doesn't support notifications."
          : "You'll always see everything under Notifications in the app.";

  return (
    <>
      <Group footer={footer}>
        {state === "enabled" || state === "disabled" ? (
          <Switch size="lg" className={clsx("px-4 py-3.5", busy && "pointer-events-none opacity-60")} label="Notifications on this phone" checked={state === "enabled"} onChange={(on) => (on ? enable() : disable())} />
        ) : (
          <Row title="Notifications on this phone" value={state === null ? "Checking…" : "Off"} />
        )}
      </Group>
      <Group header="Tell me about">
        {ALERTS.filter((a) => !a.managers || canManageStaff).map((a) => (
          <Switch size="lg" key={a.key} className="px-4 py-3.5" label={a.label} description={a.description} checked={!muted.has(a.key)} onChange={(on) => toggle(a.key, on)} />
        ))}
      </Group>
    </>
  );
}
