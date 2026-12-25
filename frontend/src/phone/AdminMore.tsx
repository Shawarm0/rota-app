import { useState } from "react";
import { CalendarDays, Download, Hourglass, LogIn, Megaphone } from "lucide-react";
import { Avatar } from "../components/ui/Avatar";
import { Segmented } from "../components/ui/Segmented";
import type { MenuItem } from "../components/ui/Menu";
import { WeekChart } from "../components/admin/WeekChart";
import { utcDay, type Waiting, type WaitingTab } from "../components/admin/useWaiting";
import { whenText, dayWords } from "../lib/adminFormat";
import { METRICS, RANGES, amount, downloadBusinesses, downloadWeeks, extraRows, reachRows, type Range } from "../lib/adminStats";
import { term } from "../lib/terms";
import { Share, extraText, type StatsPage } from "../pages/admin/AdminStatsPage";
import { ActionSheet } from "./ActionSheet";
import { SelectRow } from "./Admin";
import { Group, PhoneEmpty, PhoneLoading, PhonePage, Pill, Row } from "./ui";

// The admin's Statistics and Waiting pages on a phone

export function PhoneAdminStats({ s }: { s: StatsPage }) {
  const { data } = s;
  return (
    <PhonePage
      title="Statistics"
      subtitle={s.businessName ?? "Every business, week by week"}
      header={<Segmented<Range> label="How far back" className="flex w-full" value={s.range} onChange={s.setRange} options={[...RANGES]} />}
    >
      {(s.businesses?.length ?? 0) > 1 && (
        <Group>
          <SelectRow label="Business" value={s.business} onChange={s.setBusiness} options={[{ value: "", label: "All businesses" }, ...(s.businesses ?? []).map((b) => ({ value: b.id, label: b.name }))]} />
        </Group>
      )}
      {s.isLoading ? (
        <PhoneLoading rows={6} />
      ) : s.isError || !data ? (
        <Group>
          <Row title="Couldn't load the statistics" subtitle="Try again in a minute." />
        </Group>
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-2.5">
            {METRICS.map((m) => (
              <WeekChart key={m.id} metric={m.id} weeks={data.weeks} />
            ))}
          </div>
          {!s.business && (
            <Group header="Business by business" footer="People who used it this week, and shifts this week.">
              {data.businesses.map((b) => (
                <Row
                  key={b.id}
                  to={`/admin/businesses/${b.id}`}
                  state={{ backLabel: "Statistics" }}
                  title={b.name}
                  subtitle={`${b.usedThisWeek} of ${b.people} people · ${b.shiftsThisWeek} shifts · ${amount(b.hoursThisWeek, "h")}`}
                  value={b.pausedAt ? <Pill tone="warn">Paused</Pill> : b.lastUsed ? dayWords(b.lastUsed) : "never used"}
                />
              ))}
            </Group>
          )}
          <Group header="Extras">
            {extraRows(data.extras).map((x) => (
              <Row key={x.id} title={x.label} subtitle={extraText(x, !!s.business)} />
            ))}
          </Group>
          <Group header={`How people use it · ${amount(data.reach.people)} active`}>
            {reachRows(data.reach).map((r) => (
              <div key={r.label} className="px-4 py-3">
                <Share label={r.label} n={r.n} of={data.reach.people} />
              </div>
            ))}
          </Group>
          <Group footer="Spreadsheet files (CSV).">
            <Row icon={Download} title="Download the weeks" tone="accent" onClick={() => downloadWeeks(data.weeks, s.businessName)} chevron={false} />
            {!s.business && <Row icon={Download} title="Download the businesses" tone="accent" onClick={() => downloadBusinesses(data.businesses)} chevron={false} />}
          </Group>
        </>
      )}
    </PhonePage>
  );
}

export function PhoneAdminWaiting({ w }: { w: Waiting }) {
  const [sheet, setSheet] = useState<{ title: string; items: MenuItem[] } | null>(null);
  const empty = { holidays: "No holidays waiting", shifts: "Every shift has someone on it", rotas: "No draft rotas" }[w.tab];
  return (
    <PhonePage
      title="Waiting"
      subtitle="Things that still need someone"
      header={
        <Segmented<WaitingTab>
          label="Show"
          className="flex w-full [&>button]:px-1"
          value={w.tab}
          onChange={w.setTab}
          options={[
            { value: "holidays", label: `Holidays ${w.holidays.length}` },
            { value: "shifts", label: `Shifts ${w.shifts.length}` },
            { value: "rotas", label: `Drafts ${w.rotas.length}` },
          ]}
        />
      }
    >
      {(w.businesses?.length ?? 0) > 1 && (
        <Group>
          <SelectRow label="Business" value={w.business} onChange={w.setBusiness} options={[{ value: "", label: "All businesses" }, ...(w.businesses ?? []).map((b) => ({ value: b.id, label: b.name }))]} />
        </Group>
      )}
      {w.isLoading ? (
        <PhoneLoading rows={5} />
      ) : !w[w.tab].length ? (
        <PhoneEmpty icon={Hourglass} title={empty} />
      ) : (
        <Group footer={{ holidays: "Tap to approve or decline.", shifts: "Tap to ask staff to cover it.", rotas: "Tap to open the business as its owner." }[w.tab]}>
          {w.tab === "holidays" &&
            w.holidays.map((h) => {
              const name = `${h.person.firstName} ${h.person.lastName}`;
              const dates = h.days > 1 ? `${utcDay(h.start)} to ${utcDay(h.end)}` : utcDay(h.start);
              return (
                <Row
                  key={h.key}
                  leading={<Avatar userId={h.person.id} firstName={h.person.firstName} lastName={h.person.lastName} />}
                  title={name}
                  subtitle={
                    <>
                      <span className="block text-fg-2">{dates}</span>
                      {[h.person.business?.name, `asked ${whenText(h.askedAt)}`].filter(Boolean).join(" · ")}
                      {h.reason && <span className="block truncate">“{h.reason}”</span>}
                    </>
                  }
                  onClick={() =>
                    setSheet({
                      title: `${name} · ${dates}`,
                      items: [
                        { label: "Approve", onSelect: () => w.approve(h) },
                        { label: "Decline", onSelect: () => w.decline(h), danger: true },
                      ],
                    })
                  }
                  disabled={w.busy}
                  chevron
                />
              );
            })}
          {w.tab === "shifts" &&
            w.shifts.map((s) => (
              <Row
                key={s.id}
                title={`${utcDay(s.date)} · ${s.startTime} – ${s.endTime}`}
                subtitle={[s.rota.business.name, s.location ?? s.rota.location?.name].filter(Boolean).join(" · ")}
                value={<Megaphone className="h-4 w-4 text-iris" />}
                onClick={() => w.askCover(s)}
                disabled={w.busy}
                chevron={false}
                label={`Ask staff to cover ${utcDay(s.date)}, ${s.startTime} to ${s.endTime}`}
              />
            ))}
          {w.tab === "rotas" &&
            w.rotas.map((r) => {
              const owner = w.ownerOf(r.business.id);
              return (
                <Row
                  key={r.id}
                  icon={CalendarDays}
                  title={`${r.location?.name ?? `No ${term.store}`} · ${utcDay(r.startDate, false)} – ${utcDay(r.endDate, false)}`}
                  subtitle={`${r.business.name} · ${r._count.shifts} ${r._count.shifts === 1 ? "shift" : "shifts"} · changed ${whenText(r.updatedAt)}`}
                  value={owner && <LogIn className="h-4 w-4 text-iris" />}
                  onClick={owner && (() => w.openAsOwner(r.business.id))}
                  chevron={false}
                />
              );
            })}
        </Group>
      )}
      <ActionSheet open={!!sheet} onClose={() => setSheet(null)} title={sheet?.title} items={sheet?.items ?? []} />
    </PhonePage>
  );
}
