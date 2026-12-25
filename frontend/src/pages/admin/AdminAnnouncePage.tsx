import { useState } from "react";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { compactFieldClass } from "../../components/ui/styles";
import { confirmAction } from "../../lib/confirm";
import { formatActivityDate, formatActivityTime } from "../../lib/activity";
import { useAdminActivity, useAnnounce, useAnnouncementReads, useAudienceSize } from "../../hooks/useAdmin";
import { useBusinesses } from "../../hooks/useBusinesses";
import { Megaphone, Send } from "lucide-react";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminAnnounce } from "../../phone/Admin";

type Role = "OWNER" | "MANAGER" | "EMPLOYEE";
export const ROLES: { value: Role; label: string }[] = [
  { value: "OWNER", label: "Owners" },
  { value: "MANAGER", label: `${term.Store} managers` },
  { value: "EMPLOYEE", label: "Employees" },
];

// "12 people, 5 have read it"; just the people for ones sent before reading was counted
export function readText(d: { count?: number; announcementId?: string }, reads: Record<string, number> | undefined) {
  const count = d.count ?? 0;
  const people = `${count} ${count === 1 ? "person" : "people"}`;
  if (!d.announcementId || !reads) return people;
  const read = reads[d.announcementId] ?? 0;
  return `${people}, ${read ? `${read} ${read === 1 ? "has" : "have"} read it` : "no one has read it yet"}`;
}

// Who an announcement goes to, what it says, and sending it. Shared by the desktop and phone pages.
export function useAnnouncement() {
  const { data: businesses } = useBusinesses();
  const announce = useAnnounce();
  const history = useAdminActivity({ action: "ANNOUNCE" });
  const { data: reads } = useAnnouncementReads();
  const [businessId, setBusinessId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [roles, setRoles] = useState<Role[]>(["OWNER", "MANAGER", "EMPLOYEE"]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const audience = {
    businessId: businessId || undefined,
    locationId: locationId || undefined,
    // Everyone ticked means no role filter
    roles: roles.length === 3 ? undefined : roles,
  };
  const { data: size } = useAudienceSize(audience);
  const stores = businesses?.find((b) => b.id === businessId)?.locations ?? [];
  const count = size?.count ?? 0;
  const ready = !!title.trim() && !!body.trim() && roles.length > 0 && count > 0;

  const who = [
    roles.length === 3 ? "Everyone" : ROLES.filter((r) => roles.includes(r.value)).map((r) => r.label.toLowerCase()).join(" and "),
    locationId ? `at ${stores.find((s) => s.id === locationId)?.name}` : businessId ? `at ${businesses?.find((b) => b.id === businessId)?.name}` : "in every business",
  ].join(" ");

  const send = () =>
    confirmAction({
      title: `Send to ${count} ${count === 1 ? "person" : "people"}?`,
      body: `${who}. It can't be taken back once sent.`,
      confirmLabel: "Send",
      tone: "default",
    }).then(
      (ok) =>
        ok &&
        announce.mutate(
          { ...audience, title: title.trim(), body: body.trim() },
          {
            onSuccess: () => {
              setTitle("");
              setBody("");
            },
          },
        ),
    );

  const past = (history.data?.pages.flatMap((p) => p.items) ?? []).filter((e) => e.action === "ANNOUNCE");

  return {
    businesses,
    stores,
    businessId,
    setBusiness: (id: string) => {
      setBusinessId(id);
      setLocationId("");
    },
    locationId,
    setLocationId,
    roles,
    setRoles,
    toggleRole: (role: Role, on: boolean) => setRoles((rs) => (on ? [...rs, role] : rs.filter((x) => x !== role))),
    title,
    setTitle,
    body,
    setBody,
    count,
    who,
    ready,
    send,
    sending: announce.isPending,
    past,
    reads,
    historyLoading: history.isLoading,
  };
}
export type Announcement = ReturnType<typeof useAnnouncement>;

// A message that lands in people's notifications (and on their phones if they've turned alerts on)
export function AdminAnnouncePage() {
  const a = useAnnouncement();
  return useIsDesktop() ? <AnnounceDesktop a={a} /> : <PhoneAdminAnnounce a={a} />;
}

function AnnounceDesktop({ a }: { a: Announcement }) {
  const { businesses, stores, businessId, locationId, setLocationId, roles, setRoles, title, setTitle, body, setBody, count, who, ready, send, past } = a;
  return (
    <>
      <TopBar title="Announcements" subtitle={`Message everyone, a business, ${term.aStore} or just its managers`} />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <Card padding={false} className="overflow-hidden">
          <CardHeader title={<span className="flex items-center gap-2"><Megaphone className="h-4 w-4 text-fg-3" /> New announcement</span>} divided />
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Business"
                value={businessId}
                onChange={(e) => a.setBusiness(e.target.value)}
                className={`${compactFieldClass} cursor-pointer`}
              >
                <option value="">Every business</option>
                {businesses?.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              {businessId && stores.length > 0 && (
                <select aria-label={term.Store} value={locationId} onChange={(e) => setLocationId(e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
                  <option value="">Every {term.store}</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              )}
            </div>
            <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
              <legend className="mb-1.5 text-[13px] font-medium text-fg-2">Who</legend>
              {ROLES.map((r) => (
                <label key={r.value} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={roles.includes(r.value)}
                    onChange={(e) => setRoles((rs) => (e.target.checked ? [...rs, r.value] : rs.filter((x) => x !== r.value)))}
                  />
                  {r.label}
                </label>
              ))}
            </fieldset>
            <Input id="announceTitle" label="Title" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. New feature: see who's on" />
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-fg-2">Message</span>
              <textarea
                value={body}
                maxLength={500}
                rows={4}
                onChange={(e) => setBody(e.target.value)}
                className="rounded-control border border-line-strong bg-white px-3 py-2 text-sm outline-none focus:border-iris focus:ring-[3px] focus:ring-iris-tint"
                placeholder="What do people need to know?"
              />
              <span className="text-right text-xs text-fg-3">{body.length}/500</span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
              <p className="text-[13px] text-fg-2">
                {roles.length === 0 ? "Tick at least one group" : `Goes to ${count} ${count === 1 ? "person" : "people"}: ${who}`}
              </p>
              <Button onClick={send} disabled={!ready} loading={a.sending}>
                <Send className="h-4 w-4" /> Send
              </Button>
            </div>
          </div>
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader title="Sent before" divided />
          {a.historyLoading ? (
            <ListSkeleton rows={2} />
          ) : !past.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">No announcements yet.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {past.map((e) => {
                const d = (e.details ?? {}) as { title?: string; body?: string; count?: number; announcementId?: string };
                return (
                  <li key={e.id} className="px-4 py-3 sm:px-5">
                    <p className="text-sm font-medium">{d.title}</p>
                    {d.body && <p className="whitespace-pre-line text-[13px] text-fg-2">{d.body}</p>}
                    <p className="mt-0.5 text-xs text-fg-3">
                      {formatActivityDate(e.createdAt)} {formatActivityTime(e.createdAt)} · {readText(d, a.reads)} · by {e.user.firstName} {e.user.lastName}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
