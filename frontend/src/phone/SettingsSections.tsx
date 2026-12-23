import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Copy, Link2, RefreshCw } from "lucide-react";
import clsx from "clsx";
import { BarButton, BigButton, FieldRow, Group, PhonePage, PickerRow, Row, type BackTo } from "./ui";
import { Switch } from "../components/ui/Switch";
import { Badge } from "../components/ui/Badge";
import { ProfilePhoto } from "../components/people/ProfilePhoto";
import { toast } from "../components/ui/Toast";
import { PLACE_CHOICES, placeWordExample, usePlaceWordSettings } from "../components/settings/PlaceWordCard";
import { useCalendarFeed } from "../pages/SettingsPage";
import { useLocations } from "../hooks/useLocations";
import { usePermissions } from "../hooks/usePermissions";
import { useRotaLength, useSetBusinessRotaLength, useSetStoreRotaLength } from "../hooks/useRotaLength";
import { useChangePassword } from "../hooks/useUsers";
import { useAuthStore } from "../stores/authStore";
import { roleLabel } from "../lib/navigation";
import { WEEK_OPTIONS, weeksLabel } from "../lib/rotaLength";
import { term } from "../lib/terms";
import * as userApi from "../api/user.api";

// Settings' own pages on phones, built from the phone's lists rather than the desktop's cards: each
// change saves as it's made, or with Save in the top corner when there's typing to finish.

type Page = { back: BackTo };

export function PhoneProfile({ back }: Page) {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const { isAssistantManager } = usePermissions();
  const saved = { firstName: user?.firstName ?? "", lastName: user?.lastName ?? "", phone: user?.phone ?? "" };
  const [v, setV] = useState(saved);
  useEffect(() => setV(saved), [user?.firstName, user?.lastName, user?.phone]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = v.firstName.trim() !== saved.firstName || v.lastName.trim() !== saved.lastName || v.phone.trim() !== saved.phone;
  const valid = !!v.firstName.trim() && !!v.lastName.trim();
  const save = useMutation({
    mutationFn: userApi.updateProfile,
    onSuccess: (data) => {
      setUser({ ...useAuthStore.getState().user!, ...data });
      toast("Profile saved", "success");
    },
    onError: (err: any) => toast(err.response?.data?.error?.details?.[0]?.message || err.response?.data?.error?.message || "Couldn't save your profile", "error"),
  });
  if (!user) return null;
  return (
    <PhonePage
      title="Profile"
      large={false}
      back={back}
      right={
        <BarButton strong disabled={!changed || !valid || save.isPending} onClick={() => save.mutate({ firstName: v.firstName.trim(), lastName: v.lastName.trim(), phone: v.phone.trim() || null })}>
          Save
        </BarButton>
      }
    >
      <div className="flex flex-col items-center pb-6 pt-2 text-center">
        <ProfilePhoto user={user} />
        <p className="mt-3 text-[13px] text-fg-3">Tap to change your picture</p>
      </div>
      <Group>
        <FieldRow label="First name" value={v.firstName} onChange={(firstName) => setV({ ...v, firstName })} autoComplete="given-name" />
        <FieldRow label="Last name" value={v.lastName} onChange={(lastName) => setV({ ...v, lastName })} autoComplete="family-name" />
      </Group>
      <Group footer="Your managers can see your phone number.">
        <FieldRow label="Phone" type="tel" inputMode="tel" value={v.phone} onChange={(phone) => setV({ ...v, phone })} placeholder="Optional" autoComplete="tel" />
      </Group>
      <Group footer="Ask a manager to change your email.">
        <Row title="Email" value={<span className="block max-w-[13rem] truncate">{user.email}</span>} />
        <Row title="Role" value={<Badge variant="blue">{roleLabel(user.role, isAssistantManager)}</Badge>} />
        {user.location && <Row title={`Home ${term.store}`} value={user.location.name} />}
      </Group>
    </PhonePage>
  );
}

export function PhonePassword({ back }: Page) {
  const change = useChangePassword();
  const [v, setV] = useState({ current: "", next: "", confirm: "" });
  const tooShort = v.next.length > 0 && v.next.length < 8;
  const mismatch = v.confirm.length > 0 && v.confirm !== v.next;
  const ready = !!v.current && v.next.length >= 8 && v.confirm === v.next;
  const footer = tooShort ? "At least 8 characters." : mismatch ? "The new passwords don't match." : "At least 8 characters. You stay signed in on this phone.";
  return (
    <PhonePage title="Password" large={false} back={back}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) change.mutate({ currentPassword: v.current, newPassword: v.next }, { onSuccess: () => setV({ current: "", next: "", confirm: "" }) });
        }}
      >
        <Group>
          <FieldRow label="Current" type="password" value={v.current} onChange={(current) => setV({ ...v, current })} placeholder="Your password now" autoComplete="current-password" />
        </Group>
        <Group footer={<span className={clsx((tooShort || mismatch) && "text-bad")}>{footer}</span>}>
          <FieldRow label="New" type="password" value={v.next} onChange={(next) => setV({ ...v, next })} placeholder="New password" autoComplete="new-password" />
          <FieldRow label="Confirm" type="password" value={v.confirm} onChange={(confirm) => setV({ ...v, confirm })} placeholder="Type it again" autoComplete="new-password" />
        </Group>
        <div className="flex flex-col">
          <BigButton type="submit" tone="iris" disabled={!ready} loading={change.isPending}>
            Change password
          </BigButton>
        </div>
      </form>
    </PhonePage>
  );
}

export function PhoneCalendarFeed({ back }: Page) {
  const { token, url, webcal, copied, copy, turnOn, turnOff, renew } = useCalendarFeed();
  const busy = turnOn.isPending || turnOff.isPending;
  return (
    <PhonePage title="Calendar feed" large={false} back={back}>
      <Group footer="Your published shifts and approved holidays appear in Google, Apple or Outlook calendar and stay up to date.">
        <Switch
          size="lg"
          className={clsx("px-4 py-3.5", busy && "pointer-events-none opacity-60")}
          label="Add shifts to my calendar"
          checked={!!token}
          onChange={(on) => (on ? turnOn.mutate() : turnOff.mutate())}
        />
      </Group>
      {token && url && (
        <>
          <Group header="Subscribe">
            <Row icon={Link2} title="Open in Apple Calendar or Outlook" tone="accent" onClick={() => (window.location.href = webcal!)} />
            <Row icon={Link2} title="Add to Google Calendar" tone="accent" onClick={() => window.open(`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal ?? "")}`, "_blank", "noreferrer")} />
            <Row icon={copied ? Check : Copy} title={copied ? "Link copied" : "Copy link"} tone="accent" onClick={copy} />
          </Group>
          <Group footer="Anyone with this link can see your shifts. If it gets shared, make a new one and the old link stops working.">
            <Row icon={RefreshCw} title="Make a new link" tone="accent" onClick={renew} />
          </Group>
        </>
      )}
    </PhonePage>
  );
}

export function PhoneBusiness({ back }: Page) {
  const { business, choice, setChoice, one, setOne, many, setMany, picked, changed, save, shared, setShared, toggleShared, sample } = usePlaceWordSettings();
  return (
    <PhonePage
      title="Your business"
      large={false}
      back={back}
      right={
        <BarButton strong disabled={!changed || save.isPending} onClick={() => picked && save.mutate(picked)}>
          Save
        </BarButton>
      }
    >
      <Group header="What you call your places of work" footer={`For example: ${placeWordExample(sample)}. Everyone at ${business?.name || "the business"} sees this word, and the app reloads once to use it.`}>
        <div role="radiogroup" aria-label="What you call your places of work" className="divide-y divide-line-soft">
          {PLACE_CHOICES.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={choice === o.value}
              onClick={() => setChoice(o.value)}
              className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-line-soft"
            >
              <span className="flex-1 text-[16px]">{o.label}</span>
              <Check className={clsx("h-5 w-5 text-iris", choice !== o.value && "invisible")} strokeWidth={2.4} />
            </button>
          ))}
        </div>
      </Group>
      {choice === "other" && (
        <Group header="Your own word">
          <FieldRow label="One" value={one} onChange={setOne} placeholder="e.g. depot" maxLength={30} autoFocus />
          <FieldRow label="More than one" value={many} onChange={setMany} placeholder="e.g. depots" maxLength={30} />
        </Group>
      )}
      <Group
        footer={
          shared
            ? `Employees belong to the business, not one ${term.store}. Any ${term.store}'s rota can include them, with no approval needed.`
            : `Off: each employee has a home ${term.store}, and working at another needs their manager's OK. Turn on if people move between ${term.stores}, like a building firm's sites.`
        }
      >
        <Switch size="lg" className={clsx("px-4 py-3.5", setShared.isPending && "pointer-events-none opacity-60")} checked={shared} onChange={toggleShared} label={`Staff work across every ${term.store}`} />
      </Group>
    </PhonePage>
  );
}

export function PhoneRotaLength({ back, isOwner }: Page & { isOwner: boolean }) {
  const { data: locations } = useLocations();
  const { canEditStoreId } = usePermissions();
  const { businessWeeks } = useRotaLength();
  const saveBusiness = useSetBusinessRotaLength();
  const saveStore = useSetStoreRotaLength();
  const stores = (locations ?? []).filter((l) => canEditStoreId(l.id));
  // With one store the default is all an owner needs, unless its manager has chosen otherwise
  const rows = isOwner && stores.length === 1 && !stores[0].rotaWeeks ? [] : stores;
  const pendingStore = saveStore.isPending ? saveStore.variables : null;
  return (
    <PhonePage title="Rota length" large={false} back={back}>
      {isOwner && (
        <Group footer={rows.length ? `For every ${term.store} without its own length.` : "How many weeks a new rota covers. Rotas you've already started keep their length."}>
          <PickerRow
            id="rota-length-business"
            title="Business default"
            value={String(saveBusiness.isPending ? saveBusiness.variables : businessWeeks)}
            options={WEEK_OPTIONS}
            disabled={saveBusiness.isPending}
            onChange={(w) => saveBusiness.mutate(Number(w))}
          />
        </Group>
      )}
      {rows.length > 0 && (
        <Group header={term.Stores} footer={isOwner ? "Rotas you've already started keep their length." : "How many weeks a new rota covers. Rotas you've already started keep their length."}>
          {rows.map((s) => {
            const value = pendingStore?.id === s.id ? pendingStore.rotaWeeks : (s.rotaWeeks ?? null);
            return (
              <PickerRow
                key={s.id}
                id={`rota-length-${s.id}`}
                title={s.name}
                value={value === null ? "" : String(value)}
                options={[{ value: "", label: `Default (${weeksLabel(businessWeeks)})` }, ...WEEK_OPTIONS]}
                disabled={pendingStore?.id === s.id}
                onChange={(w) => saveStore.mutate({ id: s.id, rotaWeeks: w ? Number(w) : null })}
              />
            );
          })}
        </Group>
      )}
      {!isOwner && locations && !stores.length && <p className="px-4 text-[15px] text-fg-3">You don't run {term.aStore} yet, so there's nothing to set.</p>}
    </PhonePage>
  );
}
