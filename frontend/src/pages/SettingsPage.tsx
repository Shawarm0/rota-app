import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import { Bell, Building2, CalendarDays, CalendarRange, Check, Copy, KeyRound, LogOut, Moon, RefreshCw, ShieldCheck, Smartphone, User as UserIcon } from "lucide-react";
import { TwoStepCard } from "../components/settings/TwoStep";
import { PlaceWordCard } from "../components/settings/PlaceWordCard";
import { RotaLengthCard } from "../components/settings/RotaLengthCard";
import { IphoneAppCard } from "../components/settings/IphoneAppCard";
import { PrivacyCard } from "../components/settings/DeleteAccount";
import { inIosApp } from "../lib/iosApp";
import clsx from "clsx";
import { TopBar } from "../components/layout/TopBar";
import { Card, CardHeader } from "../components/ui/Card";
import { ProfilePhoto } from "../components/people/ProfilePhoto";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Badge } from "../components/ui/Badge";
import { Switch } from "../components/ui/Switch";
import { Segmented } from "../components/ui/Segmented";
import { PasswordField } from "../components/ui/PasswordField";
import { toast } from "../components/ui/Toast";
import { confirmAction } from "../lib/confirm";
import { roleLabel } from "../lib/navigation";
import { useTheme, type ThemeChoice } from "../lib/theme";
import { API_URL } from "../lib/constants";
import { usePermissions } from "../hooks/usePermissions";
import { useAuthStore } from "../stores/authStore";
import { useChangePassword } from "../hooks/useUsers";
import { useLogout } from "../hooks/useAuth";
import { usePushNotifications } from "../hooks/usePushNotifications";
import * as userApi from "../api/user.api";
import { term } from "../lib/terms";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { PhoneSettings } from "../phone/Settings";

const SECTIONS = [
  { id: "profile", label: "Profile", icon: UserIcon },
  { id: "business", label: "Your business", icon: Building2 },
  { id: "rotas", label: "Rota length", icon: CalendarRange },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "iphone", label: "This iPhone", icon: Smartphone },
  { id: "calendar", label: "Calendar feed", icon: CalendarDays },
  { id: "appearance", label: "Appearance", icon: Moon },
  { id: "password", label: "Password", icon: KeyRound },
  { id: "two-step", label: "Two-step sign-in", icon: Smartphone },
  { id: "privacy", label: "Privacy", icon: ShieldCheck },
];

function SettingsPageDesktop() {
  const user = useAuthStore((s) => s.user);
  const logoutMutation = useLogout();
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const isOwner = user?.role === "OWNER";
  const setsRotas = isOwner || user?.role === "MANAGER";
  const sections = (isSystemAdmin ? SECTIONS.filter((s) => s.id !== "notifications" && s.id !== "calendar") : SECTIONS)
    .filter((s) => s.id !== "business" || isOwner)
    .filter((s) => s.id !== "two-step" || isSystemAdmin)
    .filter((s) => s.id !== "rotas" || setsRotas)
    // Only inside the iOS app, for someone with shifts
    .filter((s) => s.id !== "iphone" || (inIosApp() && !isSystemAdmin));
  const [active, setActive] = useState(sections[0].id);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash]);

  // Highlight the section in view in the side menu
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    });
    // Links like /settings#calendar
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <TopBar title="Settings" />
      <div className="grid max-w-[1040px] gap-5 px-4 pb-10 pt-3 md:px-8 md:pt-0 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-6 space-y-0.5">
            {sections.map((s) => {
              const Icon = s.icon;
              return (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                      setActive(s.id);
                    }}
                    className={clsx(
                      "flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors",
                      active === s.id ? "bg-white text-fg shadow-card" : "text-fg-2 hover:bg-line-soft hover:text-fg",
                    )}
                  >
                    <Icon className={clsx("h-4 w-4", active === s.id ? "text-iris" : "text-fg-3")} />
                    {s.label}
                  </a>
                </li>
              );
            })}
            <li className="pt-3">
              <button onClick={() => logoutMutation.mutate()} className="flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-bad hover:bg-bad-soft">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </li>
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-4 md:gap-5">
          <ProfileCard />
          {isOwner && <PlaceWordCard />}
          {setsRotas && <RotaLengthCard isOwner={isOwner} />}
          {!isSystemAdmin && <NotificationsCard />}
          {!isSystemAdmin && inIosApp() && <IphoneAppCard />}
          {!isSystemAdmin && <CalendarFeedCard />}
          <AppearanceCard />
          <PasswordCard />
          {isSystemAdmin && <TwoStepCard />}
          <PrivacyCard />
          <Card padding={false} className="lg:hidden">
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
      </div>
    </>
  );
}

export function ProfileCard() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const { isAssistantManager } = usePermissions();
  const form = useForm<{ firstName: string; lastName: string; phone: string }>({
    values: { firstName: user?.firstName ?? "", lastName: user?.lastName ?? "", phone: user?.phone ?? "" },
  });
  const save = useMutation({
    mutationFn: userApi.updateProfile,
    onSuccess: (data) => {
      setUser({ ...useAuthStore.getState().user!, ...data });
      toast("Profile saved", "success");
    },
    onError: (err: any) => toast(err.response?.data?.error?.details?.[0]?.message || err.response?.data?.error?.message || "Couldn't save your profile", "error"),
  });

  return (
    <Card padding={false} id="profile" className="scroll-mt-6">
      <div className="flex items-center gap-4 border-b border-line-soft px-4 py-4 sm:px-5 sm:py-5">
        {user && <ProfilePhoto user={user} />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-semibold">
            {user?.firstName} {user?.lastName}
          </p>
          <p className="truncate text-sm text-fg-3">
            {user?.email}
            {user?.location && ` · ${user.location.name}`}
          </p>
        </div>
        <Badge variant="blue">{roleLabel(user?.role, isAssistantManager)}</Badge>
      </div>
      <form
        onSubmit={form.handleSubmit((d) => save.mutate({ firstName: d.firstName.trim(), lastName: d.lastName.trim(), phone: d.phone.trim() || null }))}
        className="space-y-4 px-4 py-4 sm:px-5 sm:py-5"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Input id="profileFirst" label="First name" error={form.formState.errors.firstName?.message} {...form.register("firstName", { required: "Required" })} />
          <Input id="profileLast" label="Last name" error={form.formState.errors.lastName?.message} {...form.register("lastName", { required: "Required" })} />
        </div>
        <Input id="profilePhone" label="Phone (optional)" type="tel" inputMode="tel" placeholder="07700 900123" {...form.register("phone")} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-[12px] text-fg-3">Your managers can see your phone number. Ask a manager to change your email.</p>
          <Button type="submit" variant="dark" loading={save.isPending} disabled={!form.formState.isDirty}>
            Save profile
          </Button>
        </div>
      </form>
    </Card>
  );
}

// The alert groups the server sends; managers also hear about requests and staff from other stores
export const ALERTS: { key: string; label: string; description: string; managers?: boolean }[] = [
  { key: "ROTA", label: "New rotas and shifts", description: "A rota is published or you're given an extra shift" },
  { key: "COVER", label: "Shifts needing cover", description: "Someone's asked for a shift to be picked up" },
  { key: "HOLIDAY", label: "Holidays", description: "Decisions on your holidays, and requests from your team" },
  { key: "STAFF", label: `Staff from other ${term.stores}`, description: `Approvals for staff working at another ${term.store}`, managers: true },
  { key: "ACCOUNT", label: "Password requests", description: "Someone can't sign in and needs a new password", managers: true },
];

export function NotificationsCard() {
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

  return (
    <Card padding={false} id="notifications" className="scroll-mt-6">
      <CardHeader
        title="Phone notifications"
        subtitle="Alerts on this device. You'll always see everything under Notifications in the app."
        actions={
          (state === "enabled" || state === "disabled") && (
            <Button variant={state === "enabled" ? "secondary" : "primary"} loading={busy} onClick={state === "enabled" ? disable : enable}>
              {state === "enabled" ? "Turn off here" : "Turn on"}
            </Button>
          )
        }
      />
      <div className="px-4 pb-1 empty:hidden sm:px-5">
        {state === "needs-install" && (
          <p className="pb-3 text-[13px] text-fg-2">
            On iPhone, tap <span className="font-medium">Share</span> in Safari, choose <span className="font-medium">Add to Home Screen</span>, then open the app from
            your home screen and come back here.
          </p>
        )}
        {state === null && <p className="pb-3 text-[13px] text-fg-3">Checking…</p>}
        {state === "unsupported" && <p className="pb-3 text-[13px] text-fg-2">This browser doesn't support notifications.</p>}
        {state === "denied" && <p className="pb-3 text-[13px] text-fg-2">Notifications are blocked. Allow them for this app in your phone's settings, then reopen the app.</p>}
        {state === "enabled" && <p className="pb-3 text-[13px] font-medium text-ok">On for this device</p>}
      </div>
      <div className="divide-y divide-line-soft border-t border-line-soft">
        {ALERTS.filter((a) => !a.managers || canManageStaff).map((a) => (
          <Switch
            key={a.key}
            className="px-4 py-3.5 sm:px-5"
            label={a.label}
            description={a.description}
            checked={!muted.has(a.key)}
            onChange={(on) => toggle(a.key, on)}
          />
        ))}
      </div>
    </Card>
  );
}

// A private link calendar apps subscribe to, so shifts show up in Google, Apple or Outlook calendars
// The feed's link and switching it on, off or to a new link; shared with the phone's page
export function useCalendarFeed() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [copied, setCopied] = useState(false);
  const token = user?.calendarToken;
  const base = new URL(`${API_URL}/api/v1`, window.location.origin).toString().replace(/\/$/, "");
  const url = token ? `${base}/calendar/${token}.ics` : null;
  const webcal = url?.replace(/^https?:/, "webcal:");

  const turnOn = useMutation({
    mutationFn: userApi.enableCalendarFeed,
    onSuccess: ({ calendarToken }) => setUser({ ...useAuthStore.getState().user!, calendarToken }),
    onError: () => toast("Couldn't set up the calendar link", "error"),
  });
  const turnOff = useMutation({
    mutationFn: userApi.disableCalendarFeed,
    onSuccess: () => setUser({ ...useAuthStore.getState().user!, calendarToken: null }),
    onError: () => toast("Couldn't turn the calendar link off", "error"),
  });
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast("Copy the link by hand: select it and copy", "info");
    }
  };
  // A new link stops the old one working, so it's asked first
  const renew = async () => {
    const ok = await confirmAction({
      title: "Make a new link?",
      body: "The current link stops working. Calendars using it need the new link.",
      confirmLabel: "Make new link",
      tone: "default",
    });
    if (ok) turnOn.mutate();
  };
  return { token, url, webcal, copied, copy, turnOn, turnOff, renew };
}

export function CalendarFeedCard() {
  const { token, url, webcal, copied, copy, turnOn, turnOff, renew } = useCalendarFeed();

  return (
    <Card padding={false} id="calendar" className="scroll-mt-6">
      <CardHeader
        title="Add your shifts to your calendar"
        subtitle="Your published shifts and approved holidays appear in Google, Apple or Outlook calendar and stay up to date."
        actions={
          !token && (
            <Button onClick={() => turnOn.mutate()} loading={turnOn.isPending}>
              <CalendarDays className="h-4 w-4" /> Turn on
            </Button>
          )
        }
      />
      {token && url && (
        <div className="space-y-3 px-4 pb-5 sm:px-5">
          <div className="flex items-center gap-2 rounded-control border border-line-strong bg-canvas py-1 pl-3 pr-1">
            <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Calendar link" className="tnum min-w-0 flex-1 truncate bg-transparent text-[13px] text-fg-2 outline-none" />
            <Button size="sm" variant="secondary" onClick={copy}>
              {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={webcal} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[13px] font-medium text-white hover:bg-ink-2">
              Open in Apple or Outlook
            </a>
            <a
              href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal ?? "")}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium hover:bg-canvas"
            >
              Add to Google Calendar
            </a>
          </div>
          <p className="text-[12px] text-fg-3">Anyone with this link can see your shifts. If it gets shared, make a new one and the old link stops working.</p>
          <div className="flex flex-wrap gap-4 text-[13px]">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 font-medium text-iris hover:text-iris-hover"
              onClick={renew}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Make a new link
            </button>
            <button type="button" className="font-medium text-bad" onClick={() => turnOff.mutate()}>
              Turn off
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function AppearanceCard() {
  const choice = useTheme((s) => s.choice);
  const setChoice = useTheme((s) => s.setChoice);
  return (
    <Card padding={false} id="appearance" className="scroll-mt-6">
      <CardHeader
        title="Appearance"
        subtitle="Dark is easier on the eyes at night. Match device follows your phone or computer."
        actions={
          <Segmented<ThemeChoice>
            label="Theme"
            value={choice}
            onChange={setChoice}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "system", label: "Match device" },
            ]}
          />
        }
      />
    </Card>
  );
}

export function PasswordCard() {
  const changePassword = useChangePassword();
  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<{ currentPassword: string; newPassword: string; confirmPassword: string }>();
  return (
    <Card padding={false} id="password" className="scroll-mt-6">
      <CardHeader title="Password" subtitle="At least 8 characters" />
      <form
        onSubmit={handleSubmit((d) => changePassword.mutate({ currentPassword: d.currentPassword, newPassword: d.newPassword }, { onSuccess: () => reset() }))}
        className="space-y-4 px-4 pb-5 sm:px-5"
      >
        <PasswordField id="currentPassword" label="Current password" autoComplete="current-password" error={errors.currentPassword?.message} {...register("currentPassword", { required: "Required" })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordField
            id="newPassword"
            label="New password"
            autoComplete="new-password"
            error={errors.newPassword?.message}
            {...register("newPassword", { required: "Required", minLength: { value: 8, message: "At least 8 characters" } })}
          />
          <PasswordField
            id="confirmPassword"
            label="Confirm new password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register("confirmPassword", { required: "Required", validate: (v) => v === watch("newPassword") || "Passwords don't match" })}
          />
        </div>
        <Button type="submit" variant="dark" loading={changePassword.isPending}>
          Update password
        </Button>
      </form>
    </Card>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function SettingsPage() {
  const isDesktop = useIsDesktop();
  return isDesktop ? <SettingsPageDesktop /> : <PhoneSettings />;
}
