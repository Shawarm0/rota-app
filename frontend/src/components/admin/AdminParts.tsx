import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../ui/Avatar";
import { describeActivity, formatActivityDate, formatActivityTime } from "../../lib/activity";
import type { AdminActivityEntry } from "../../api/admin.api";

// Small building blocks shared by the admin pages

export function StatTile({ label, value, hint, to, tone }: { label: string; value: ReactNode; hint?: ReactNode; to?: string; tone?: "warn" }) {
  const body = (
    <>
      <p className="text-[13px] text-fg-3">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "warn" ? "text-warn" : ""}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-fg-3">{hint}</p>}
    </>
  );
  const cls = "block rounded-card border border-line bg-white px-4 py-3.5";
  return to ? (
    <Link to={to} className={`${cls} transition-colors hover:border-line-strong`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{children}</div>;
}

// One line of the activity log: who, what, where, and the admin behind it if they were signed in as someone
export function ActivityRow({ entry, showBusiness = true }: { entry: AdminActivityEntry; showBusiness?: boolean }) {
  const { summary, detail } = describeActivity(entry);
  const name = `${entry.user.firstName} ${entry.user.lastName}`;
  return (
    <li className="flex gap-3 px-4 py-3 sm:px-5">
      <Avatar userId={entry.user.id} firstName={entry.user.firstName} lastName={entry.user.lastName} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          {entry.user.role === "SYSTEM_ADMIN" ? (
            <span className="font-medium">{name}</span>
          ) : (
            <Link to={`/admin/people/${entry.user.id}`} className="font-medium hover:underline">
              {name}
            </Link>
          )}{" "}
          {summary}
        </p>
        {detail && <p className="truncate text-[13px] text-fg-2">{detail}</p>}
        <p className="text-xs text-fg-3">
          {formatActivityDate(entry.createdAt)} {formatActivityTime(entry.createdAt)}
          {showBusiness && entry.user.business && (
            <>
              {" · "}
              <Link to={`/admin/businesses/${entry.user.business.id}`} className="hover:underline">
                {entry.user.business.name}
              </Link>
            </>
          )}
          {entry.user.role === "SYSTEM_ADMIN" && " · Admin"}
          {entry.impersonatedBy && (
            <span className="text-warn">
              {" · "}done by {entry.impersonatedBy.firstName} {entry.impersonatedBy.lastName} (admin) signed in as them
            </span>
          )}
        </p>
      </div>
    </li>
  );
}

export function ActivityList({ items, showBusiness, empty = "Nothing yet." }: { items: AdminActivityEntry[]; showBusiness?: boolean; empty?: string }) {
  if (!items.length) return <p className="px-5 py-5 text-sm text-fg-3">{empty}</p>;
  return (
    <ul className="divide-y divide-line-soft">
      {items.map((e) => (
        <ActivityRow key={e.id} entry={e} showBusiness={showBusiness} />
      ))}
    </ul>
  );
}
