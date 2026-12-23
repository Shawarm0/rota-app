import type { ReactNode } from "react";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { confirmAction } from "../../lib/confirm";
import { StatGrid, StatTile } from "../../components/admin/AdminParts";
import { useAdminSystem, useCleanUp } from "../../hooks/useAdmin";
import { Activity, Database, Wrench } from "lucide-react";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminSystem } from "../../phone/Admin";

export const uptimeText = (s: number) => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-[13px] text-fg-3">{label}</dt>
      <dd className="text-right text-sm">{children}</dd>
    </div>
  );
}

// Clearing out what's run out, after asking. Shared with the phone's System page.
export function useHousekeeping() {
  const cleanUp = useCleanUp();
  const clear = (what: "sessions" | "notifications") =>
    confirmAction({
      title: what === "sessions" ? "Clear out old sign-ins?" : "Clear out old notifications?",
      body:
        what === "sessions"
          ? "Removes sign-ins that have already run out. No one is signed out."
          : "Removes notifications people have read that are more than 90 days old. Unread ones stay.",
      confirmLabel: "Clear",
      tone: "default",
    }).then((ok) => ok && cleanUp.mutate(what));
  return { clear };
}

export function AdminSystemPage() {
  return useIsDesktop() ? <AdminSystemPageDesktop /> : <PhoneAdminSystem />;
}

// Is it all working, what version is live, how much is stored, and housekeeping
function AdminSystemPageDesktop() {
  const { data: s, isLoading, isError, dataUpdatedAt } = useAdminSystem();
  const { clear } = useHousekeeping();

  return (
    <>
      <TopBar title="System" subtitle={dataUpdatedAt ? `Checked ${new Date(dataUpdatedAt).toLocaleTimeString("en-GB")} · every 30 seconds` : undefined} />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        {isLoading ? (
          <ListSkeleton rows={4} />
        ) : isError || !s ? (
          <Card className="border-bad/40">
            <p className="text-sm font-medium text-bad">The server didn't answer. It may be restarting or down.</p>
          </Card>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2 md:gap-5">
              <Card padding={false} className="overflow-hidden">
                <CardHeader title={<span className="flex items-center gap-2"><Activity className="h-4 w-4 text-fg-3" /> Health</span>} divided />
                <dl className="divide-y divide-line-soft px-4 sm:px-5">
                  <Row label="Server">
                    <Badge variant="green">Running</Badge>
                  </Row>
                  <Row label="Database">
                    <Badge variant={s.dbMs < 200 ? "green" : "yellow"}>Answered in {s.dbMs} ms</Badge>
                  </Row>
                  <Row label="Phone alerts">
                    <Badge variant={s.pushConfigured ? "green" : "red"}>{s.pushConfigured ? "Set up" : "Not set up"}</Badge>
                  </Row>
                  <Row label="Running for">{uptimeText(s.uptimeSeconds)}</Row>
                  <Row label="Memory">{s.memoryMb} MB</Row>
                  <Row label="Server time">{new Date(s.serverTime).toLocaleString("en-GB")}</Row>
                </dl>
              </Card>
              <Card padding={false} className="overflow-hidden">
                <CardHeader title="Version" divided />
                <dl className="divide-y divide-line-soft px-4 sm:px-5">
                  <Row label="Live version">
                    {s.commit ? (
                      <a href={`https://github.com/Shawarm0/rota-app/commit/${s.commit}`} target="_blank" rel="noreferrer" className="font-mono text-iris hover:underline">
                        {s.commit.slice(0, 7)}
                      </a>
                    ) : (
                      <span className="text-fg-3">Unknown</span>
                    )}
                  </Row>
                  {s.commitMessage && <Row label="Last change">{s.commitMessage.split("\n")[0]}</Row>}
                  <Row label="Environment">{s.environment}</Row>
                  <Row label="Node">{s.node}</Row>
                </dl>
              </Card>
            </div>

            <Card padding={false} className="overflow-hidden">
              <CardHeader title={<span className="flex items-center gap-2"><Database className="h-4 w-4 text-fg-3" /> What's stored</span>} divided />
              <div className="p-4 sm:p-5">
                <StatGrid>
                  <StatTile label="Businesses" value={s.counts.businesses} hint={`${s.counts.stores} ${term.stores}`} />
                  <StatTile label="People" value={s.counts.people} />
                  <StatTile label="Rotas" value={s.counts.rotas} hint={`${s.counts.shifts.toLocaleString()} shifts`} />
                  <StatTile label="Holiday requests" value={s.counts.holidays} />
                  <StatTile label="Notifications" value={s.counts.notifications.toLocaleString()} hint={`${s.counts.unread.toLocaleString()} unread`} />
                  <StatTile label="Activity entries" value={s.counts.activityEntries.toLocaleString()} />
                  <StatTile label="Signed in" value={s.counts.sessions} hint={`${s.counts.expiredSessions} run out`} />
                  <StatTile label="Templates" value={s.counts.templates} hint={`${s.counts.categories} colour groups · ${s.counts.phones} phones`} />
                </StatGrid>
              </div>
            </Card>

            <Card padding={false} className="overflow-hidden">
              <CardHeader title={<span className="flex items-center gap-2"><Wrench className="h-4 w-4 text-fg-3" /> Housekeeping</span>} divided />
              <div className="flex flex-col divide-y divide-line-soft px-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium">Old sign-ins</p>
                    <p className="text-[13px] text-fg-3">{s.counts.expiredSessions} that have run out. Clearing them signs no one out.</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => clear("sessions")} disabled={!s.counts.expiredSessions}>
                    Clear
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium">Old notifications</p>
                    <p className="text-[13px] text-fg-3">Read notifications more than 90 days old.</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => clear("notifications")}>
                    Clear
                  </Button>
                </div>
              </div>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
