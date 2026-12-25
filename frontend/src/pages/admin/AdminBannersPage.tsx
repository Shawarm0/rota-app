import { useEffect, useState } from "react";
import { DoorClosed, PanelTop, Plus, Trash2 } from "lucide-react";
import { AdminScreen, Block, Item, Section, Tag } from "../../components/admin/Adaptive";
import { BannerStrip } from "../../components/layout/TopBanners";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Segmented } from "../../components/ui/Segmented";
import { Select } from "../../components/ui/Select";
import { fieldClass } from "../../components/ui/styles";
import { useAdminStatus, useDeleteBanner, useSaveBanner, useSetClosure } from "../../hooks/useAdminTools";
import { useBusinesses } from "../../hooks/useBusinesses";
import type { AdminBanner } from "../../api/admin.api";
import { footerClass } from "../../lib/adminFormat";
import { confirmAction } from "../../lib/confirm";
import { momentText } from "../../lib/dateUtils";

// "2026-12-25T18:30" in the field, an exact moment on the server
const toField = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromField = (v: string) => (v ? new Date(v).toISOString() : null);

function MomentField({ id, label, value, onChange, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; hint: string }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-[13px] font-medium text-fg-2">{label}</label>
      <input id={id} type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} className={`${fieldClass} border-line-strong`} />
      {!value && <p className="text-xs text-fg-3">{hint}</p>}
    </div>
  );
}

// Messages across the top of the app, and closing Rota to everyone while it's worked on
export function AdminBannersPage() {
  const { data, isLoading } = useAdminStatus();
  const remove = useDeleteBanner();
  const setClosure = useSetClosure();
  const [editing, setEditing] = useState<{ banner: AdminBanner | null } | null>(null);
  const [closing, setClosing] = useState(false);
  const now = Date.now();
  const c = data?.closure;
  const closedNow = !!c && new Date(c.startsAt).getTime() <= now;
  const stateOf = (b: AdminBanner) => (b.endsAt && new Date(b.endsAt).getTime() <= now ? "over" : new Date(b.startsAt).getTime() > now ? "later" : "showing");
  const reopen = () => (closedNow ? setClosure.mutate(null) : confirmAction({ title: "Don't close Rota?", body: "It stays open, and the warning at the top goes.", confirmLabel: "Keep it open", tone: "default" }).then((ok) => ok && setClosure.mutate(null)));
  return (
    <AdminScreen title="Banners and closing" subtitle="A message across the top of the app, or Rota closed for a while" action={{ label: "New banner", icon: Plus, onSelect: () => setEditing({ banner: null }) }}>
      <Section title="Banners" icon={PanelTop} loading={isLoading} empty="No banners yet." subtitle="People can close a banner once they've read it. Admins don't see them.">
        {data?.banners.map((b) => {
          const state = stateOf(b);
          return (
            <Item
              key={b.id}
              title={b.message}
              subtitle={[b.business?.name ?? "Everyone", state === "later" ? `from ${momentText(b.startsAt)}` : `since ${momentText(b.startsAt)}`, b.endsAt && `${state === "over" ? "ended" : "until"} ${momentText(b.endsAt)}`].filter(Boolean).join(" · ")}
              value={<Tag tone={state === "showing" ? "ok" : state === "later" ? "iris" : "gray"}>{state === "showing" ? "Showing" : state === "later" ? "Later" : "Over"}</Tag>}
              sheetTitle={b.message}
              actions={[
                { label: "Edit", onSelect: () => setEditing({ banner: b }) },
                { label: "Remove", icon: Trash2, danger: true, onSelect: () => remove.mutate(b.id) },
              ]}
            />
          );
        })}
      </Section>
      <Section title="Close Rota" icon={DoorClosed} tone={closedNow ? "warn" : undefined}>
        <Block className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium md:text-sm">{closedNow ? "Rota is closed" : c ? `Closing ${momentText(c.startsAt)}` : "Rota is open"}</p>
            <p className="mt-0.5 text-[13px] text-fg-3">
              {c
                ? [closedNow ? "Only admins can use it" : "Everyone sees a warning from the day before", c.endsAt ? `opens again ${momentText(c.endsAt)}` : "until you open it", c.message && `“${c.message}”`].filter(Boolean).join(" · ")
                : "Close it while you fix or change something. Everyone but admins sees a page saying it's coming back."}
            </p>
          </div>
          <div className="flex gap-1.5">
            {c && <Button size="sm" variant="secondary" onClick={() => setClosing(true)}>Change</Button>}
            {c ? (
              <Button size="sm" loading={setClosure.isPending} onClick={reopen}>{closedNow ? "Open Rota" : "Don't close"}</Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setClosing(true)}>Close Rota</Button>
            )}
          </div>
        </Block>
      </Section>
      <BannerModal open={!!editing} banner={editing?.banner ?? null} onClose={() => setEditing(null)} />
      <ClosureModal open={closing} current={c ?? null} onClose={() => setClosing(false)} />
    </AdminScreen>
  );
}

function BannerModal({ open, banner, onClose }: { open: boolean; banner: AdminBanner | null; onClose: () => void }) {
  const save = useSaveBanner();
  const { data: businesses } = useBusinesses();
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"info" | "warn">("info");
  const [business, setBusiness] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  useEffect(() => {
    if (!open) return;
    setMessage(banner?.message ?? "");
    setTone(banner?.tone ?? "info");
    setBusiness(banner?.businessId ?? "");
    setFrom(toField(banner?.startsAt ?? null));
    setUntil(toField(banner?.endsAt ?? null));
  }, [open, banner]);
  const backwards = !!until && new Date(until) <= (from ? new Date(from) : new Date());
  return (
    <Modal
      open={open}
      onClose={onClose}
      dirty={!banner && !!message}
      title={banner ? "Edit banner" : "New banner"}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!message.trim() || backwards}
            loading={save.isPending}
            onClick={() => save.mutate({ id: banner?.id, message: message.trim(), tone, businessId: business || null, startsAt: fromField(from), endsAt: fromField(until) }, { onSuccess: onClose })}
          >
            {banner ? "Save" : from && new Date(from) > new Date() ? "Schedule" : "Show it"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="overflow-hidden rounded-lg border border-line">
          <BannerStrip tone={tone}>{message.trim() || "Your message"}</BannerStrip>
        </div>
        <Input id="bannerMessage" label="Message" maxLength={200} autoComplete="off" value={message} onChange={(e) => setMessage(e.target.value)} />
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Segmented<"info" | "warn"> label="Kind" className="flex w-full" value={tone} onChange={setTone} options={[{ value: "info", label: "News" }, { value: "warn", label: "Warning" }]} />
          <Select id="bannerBusiness" label="Who sees it" value={business} onChange={(e) => setBusiness(e.target.value)} options={[{ value: "", label: "Everyone" }, ...(businesses ?? []).map((b) => ({ value: b.id, label: b.name }))]} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <MomentField id="bannerFrom" label="From" value={from} onChange={setFrom} hint="Straight away" />
          <MomentField id="bannerUntil" label="Until" value={until} onChange={setUntil} hint="Until you remove it" />
        </div>
        {backwards && <p className="-mt-2 text-[13px] text-bad">It needs to end after it starts</p>}
      </div>
    </Modal>
  );
}

function ClosureModal({ open, current, onClose }: { open: boolean; current: { message: string | null; startsAt: string; endsAt: string | null } | null; onClose: () => void }) {
  const save = useSetClosure();
  const [message, setMessage] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  useEffect(() => {
    if (!open) return;
    setMessage(current?.message ?? "");
    setFrom(toField(current?.startsAt ?? null));
    setUntil(toField(current?.endsAt ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const later = !!from && new Date(from) > new Date();
  const backwards = !!until && new Date(until) <= (later ? new Date(from) : new Date());
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Close Rota"
      description="No one but admins can use it, on any device, until it opens again"
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button variant={later ? "primary" : "danger"} disabled={backwards} loading={save.isPending} onClick={() => save.mutate({ message: message.trim() || null, startsAt: fromField(from), endsAt: fromField(until) }, { onSuccess: onClose })}>
            {later ? "Schedule" : "Close it now"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <MomentField id="closeFrom" label="Closes" value={from} onChange={setFrom} hint="Straight away" />
          <MomentField id="closeUntil" label="Opens again" value={until} onChange={setUntil} hint="When you open it" />
        </div>
        {backwards && <p className="-mt-2 text-[13px] text-bad">It needs to open again after it closes</p>}
        <Input id="closeMessage" label="What people see (optional)" maxLength={200} autoComplete="off" placeholder="We're working on Rota. It'll be back soon." value={message} onChange={(e) => setMessage(e.target.value)} />
      </div>
    </Modal>
  );
}
