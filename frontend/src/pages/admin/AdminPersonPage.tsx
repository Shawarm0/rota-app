import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Menu } from "../../components/ui/Menu";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { confirmAction } from "../../lib/confirm";
import { usePersonActions } from "../../components/admin/usePersonActions";
import { SignInSection } from "../../components/admin/SignInSection";
import { ActivityList } from "../../components/admin/AdminParts";
import { roleBadge, roleText, whenText } from "../../lib/adminFormat";
import { useAdminPerson, useEndSession } from "../../hooks/useAdmin";
import { ArrowLeft, LogIn, Monitor, CalendarDays, Sun, History, BadgeCheck } from "lucide-react";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminPerson, PhoneAdminPersonLoading } from "../../phone/Admin";
import { useGoBack } from "../../phone/nav";

const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
      <dt className="w-40 flex-shrink-0 text-[13px] text-fg-3">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

// Everything about one person, what they've done, where they're signed in, and every way to help them
export function AdminPersonPage() {
  const { id } = useParams<{ id: string }>();
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const { data: p, isLoading, isError } = useAdminPerson(id);
  const actions = usePersonActions();
  const endSession = useEndSession();
  const home = p?.business ? `/admin/businesses/${p.business.id}` : "/admin/people";
  // A phone steps back to the page it came from, as an app does; desktop goes to the business
  const goBack = useGoBack(home);

  if (isLoading) return isDesktop ? <ListSkeleton rows={4} /> : <PhoneAdminPersonLoading />;
  if (isError || !p) {
    if (!isDesktop) return <PhoneAdminPersonLoading missing />;
    return (
      <div className="px-4 py-10 text-center text-sm text-fg-3 md:px-8">
        This person doesn't exist any more. <Link to="/admin/people" className="text-iris hover:underline">See everyone</Link>
      </div>
    );
  }

  const endOne = (sessionId: string) =>
    confirmAction({
      title: "Sign them out on that device?",
      body: "It goes back to the sign-in page within a few minutes.",
      confirmLabel: "Sign out",
    }).then((ok) => ok && endSession.mutate(sessionId));
  const items = actions.items(p, { view: false, afterDelete: () => (isDesktop ? navigate(home, { replace: true }) : goBack()) });

  return (
    <>
      {isDesktop ? (
      <>
      <TopBar
        eyebrow={
          p.business ? (
            <Link to={`/admin/businesses/${p.business.id}`} className="inline-flex items-center gap-1 hover:underline">
              <ArrowLeft className="h-3 w-3" /> {p.business.name}
            </Link>
          ) : (
            <Link to="/admin/people" className="inline-flex items-center gap-1 hover:underline">
              <ArrowLeft className="h-3 w-3" /> People
            </Link>
          )
        }
        title={
          <span className="flex items-center gap-3">
            <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} className={!p.active ? "opacity-50" : undefined} />
            {p.firstName} {p.lastName}
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant={roleBadge(p)}>{roleText(p)}</Badge>
            {!p.active && <Badge variant="red">Deactivated</Badge>}
            <span>{p.lastActiveAt ? `Last used Rota ${whenText(p.lastActiveAt)}` : "Not signed in anywhere"}</span>
          </span>
        }
        actions={
          <>
            {p.active && p.role !== "SYSTEM_ADMIN" && (
              <Button onClick={() => actions.signInAs(p)} loading={actions.signingIn}>
                <LogIn className="h-4 w-4" /> Sign in as {p.firstName}
              </Button>
            )}
            <Menu label={`Options for ${p.firstName} ${p.lastName}`} items={items} />
          </>
        }
      />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title="Details"
            divided
            actions={
              p.role !== "SYSTEM_ADMIN" && (
                <Button size="sm" variant="secondary" onClick={() => actions.changeRole(p)}>
                  <BadgeCheck className="h-4 w-4" /> Change role or {term.store}
                </Button>
              )
            }
          />
          <dl className="divide-y divide-line-soft px-4 sm:px-5">
            <Row label="Email">{p.email}</Row>
            <Row label="Phone">{p.phone || <span className="text-fg-3">Not shared</span>}</Row>
            <Row label="Business">{p.business ? <Link to={`/admin/businesses/${p.business.id}`} className="hover:underline">{p.business.name}</Link> : "—"}</Row>
            <Row label={`Home ${term.store}`}>{p.location?.name ?? <span className="text-fg-3">None</span>}</Row>
            {p.workStores.length > 0 && <Row label="Also works at">{p.workStores.map((w) => w.location.name).join(", ")}</Row>}
            {p.storeAccess.length > 0 && (
              <Row label="Manages too">{p.storeAccess.map((a) => `${a.location.name}${a.canEdit ? "" : " (view only)"}`).join(", ")}</Row>
            )}
            {p.category && (
              <Row label="Main role">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.category.color }} /> {p.category.name}
                </span>
              </Row>
            )}
            <Row label="Joined">{new Date(p.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</Row>
            <Row label="Phone alerts">
              {p.phones ? `On, on ${p.phones} ${p.phones === 1 ? "device" : "devices"}` : "Off"}
              {p.mutedAlerts.length > 0 && <span className="text-fg-3"> · muted: {p.mutedAlerts.map((m) => m.toLowerCase()).join(", ")}</span>}
            </Row>
            <Row label="Calendar feed">{p.hasCalendarFeed ? "On" : "Off"}</Row>
          </dl>
        </Card>

        <SignInSection p={p} menu={items} onReset={() => actions.resetPassword(p)} />

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><Monitor className="h-4 w-4 text-fg-3" /> Signed in on</span>}
            subtitle="Each sign-in on a phone or computer. Signing them out sends that device back to the sign-in page."
            divided
          />
          {!p.sessions.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">Not signed in anywhere.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {p.sessions.map((s, i) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div>
                    <p className="text-sm font-medium">Sign-in {i + 1}</p>
                    <p className="text-[13px] text-fg-3">
                      Signed in {whenText(s.signedInAt)}
                      {s.lastUsedAt && ` · last used ${whenText(s.lastUsedAt)}`}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => endOne(s.id)}>Sign out</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          <Card padding={false} className="overflow-hidden">
            <CardHeader title={<span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-fg-3" /> Upcoming shifts</span>} divided />
            {!p.upcomingShifts.length ? (
              <p className="px-5 py-5 text-sm text-fg-3">No shifts coming up.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {p.upcomingShifts.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
                    <div>
                      <p className="text-sm font-medium">{dayText(s.date)}</p>
                      <p className="text-[13px] text-fg-3">
                        {s.startTime}–{s.endTime}
                        {(s.location ?? s.rota.location?.name) && ` · ${s.location ?? s.rota.location?.name}`}
                      </p>
                    </div>
                    {s.rota.status === "DRAFT" && <Badge variant="yellow">Draft</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card padding={false} className="overflow-hidden">
            <CardHeader title={<span className="flex items-center gap-2"><Sun className="h-4 w-4 text-fg-3" /> Holidays</span>} divided />
            {!p.holidays.length ? (
              <p className="px-5 py-5 text-sm text-fg-3">No holiday requests.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {p.holidays.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{dayText(h.date)}</p>
                      {h.reason && <p className="truncate text-[13px] text-fg-3">{h.reason}</p>}
                    </div>
                    <Badge variant={h.status === "APPROVED" ? "green" : h.status === "PENDING" ? "yellow" : "gray"}>
                      {h.status === "APPROVED" ? "Approved" : h.status === "PENDING" ? "Waiting" : h.status === "REJECTED" ? "Declined" : h.status.toLowerCase()}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><History className="h-4 w-4 text-fg-3" /> What they've done</span>}
            divided
            actions={
              <Link to={`/admin/activity?person=${p.id}`} className="text-sm font-medium text-iris hover:underline">
                See all
              </Link>
            }
          />
          <ActivityList items={p.activity} showBusiness={false} empty="Nothing recorded yet." />
        </Card>
      </div>
      </>
      ) : (
        <PhoneAdminPerson
          p={p}
          items={items}
          onSignInAs={() => actions.signInAs(p)}
          signingIn={actions.signingIn}
          onReset={() => actions.resetPassword(p)}
          onEndSession={endOne}
        />
      )}
      {actions.dialogs}
    </>
  );
}
