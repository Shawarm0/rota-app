import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, ChevronRight, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import { TopBar } from "../layout/TopBar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { Menu, type MenuItem } from "../ui/Menu";
import { ListSkeleton } from "../ui/Skeleton";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { ActionSheet } from "../../phone/ActionSheet";
import { BarButton, Group, PhoneLoading, PhonePage, Pill, Row, type BackTo } from "../../phone/ui";

// The admin's pages, written once: cards and buttons on desktop; iPhone-style lists, whose rows open a sheet
// of the same actions, on a phone.

export interface Action extends MenuItem {
  // The main thing to do, as a stronger button
  primary?: boolean;
}

export function AdminScreen({ title, subtitle, back, action, children }: { title: string; subtitle?: ReactNode; back?: BackTo; action?: Action; children: ReactNode }) {
  const isDesktop = useIsDesktop();
  if (!isDesktop) {
    const Icon = action?.icon;
    return (
      <PhonePage title={title} subtitle={subtitle} back={back} right={action && <BarButton label={action.label} onClick={action.onSelect}>{Icon ? <Icon /> : action.label}</BarButton>}>
        {children}
      </PhonePage>
    );
  }
  const Icon = action?.icon;
  return (
    <>
      <TopBar
        title={title}
        subtitle={subtitle}
        eyebrow={
          back && (
            <Link to={back.to} className="inline-flex items-center gap-1 hover:underline">
              <ArrowLeft className="h-3 w-3" /> {back.label}
            </Link>
          )
        }
        actions={
          action && (
            <Button onClick={action.onSelect}>
              {Icon && <Icon className="h-4 w-4" />} {action.label}
            </Button>
          )
        }
      />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">{children}</div>
    </>
  );
}

export function Section({
  title,
  icon: Icon,
  tone,
  subtitle,
  action,
  loading,
  empty,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  tone?: "warn";
  // Under the title on desktop, under the list on a phone
  subtitle?: ReactNode;
  action?: Action;
  loading?: boolean;
  // Shown instead of an empty list
  empty?: string;
  children?: ReactNode;
}) {
  const isDesktop = useIsDesktop();
  const nothing = empty && (!children || (Array.isArray(children) && !children.flat().filter(Boolean).length));
  const ActionIcon = action?.icon;
  if (!isDesktop) {
    return (
      <Group header={<span className={clsx(tone === "warn" && "text-warn")}>{title}</span>} footer={subtitle}>
        {loading ? <PhoneLoading rows={2} /> : nothing ? <Row title={<span className="text-fg-3">{empty}</span>} /> : children}
        {action && <Row icon={ActionIcon} title={action.label} tone="accent" onClick={action.onSelect} chevron={false} />}
      </Group>
    );
  }
  return (
    <Card padding={false} className="overflow-hidden">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {Icon && <Icon className={clsx("h-4 w-4", tone === "warn" ? "text-warn" : "text-fg-3")} />} {title}
          </span>
        }
        subtitle={subtitle}
        divided
        actions={
          action && (
            <Button size="sm" variant="secondary" onClick={action.onSelect}>
              {ActionIcon && <ActionIcon className="h-4 w-4" />} {action.label}
            </Button>
          )
        }
      />
      {loading ? <ListSkeleton rows={2} /> : nothing ? <p className="px-5 py-5 text-sm text-fg-3">{empty}</p> : <ul className="divide-y divide-line-soft">{children}</ul>}
    </Card>
  );
}

// Anything that isn't a row, inside a Section
export function Block({ children, className }: { children: ReactNode; className?: string }) {
  const isDesktop = useIsDesktop();
  const cls = clsx("px-4", isDesktop ? "py-3 sm:px-5" : "py-3", className);
  return isDesktop ? <li className={cls}>{children}</li> : <div className={cls}>{children}</div>;
}

export function Item({
  leading,
  icon: Icon,
  title,
  subtitle,
  value,
  to,
  state,
  actions = [],
  sheetTitle,
}: {
  leading?: ReactNode;
  icon?: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  value?: ReactNode;
  to?: string;
  state?: unknown;
  // Buttons beside it on desktop (two at most, the rest under "…"); a sheet when it's tapped on a phone
  actions?: Action[];
  sheetTitle?: string;
}) {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const shown = actions.filter((a) => !a.hidden);

  if (!isDesktop) {
    return (
      <>
        <Row icon={Icon} leading={leading} title={title} subtitle={subtitle} value={value} to={shown.length ? undefined : to} state={state} onClick={shown.length ? () => setOpen(true) : undefined} chevron={!!to || shown.length > 0} />
        <ActionSheet open={open} onClose={() => setOpen(false)} title={sheetTitle ?? (typeof title === "string" ? title : undefined)} items={to ? [{ label: "Open", icon: ArrowRight, onSelect: () => navigate(to, { state }) }, ...shown] : shown} />
      </>
    );
  }
  const buttons = shown.length > 2 ? shown.filter((a) => a.primary).slice(0, 1) : shown;
  const rest = shown.filter((a) => !buttons.includes(a));
  const body = (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-3">
        {Icon && <Icon className="h-4 w-4 flex-shrink-0 text-fg-3" />}
        {leading}
        <span className="min-w-0">
          <span className="block text-sm font-medium">{title}</span>
          {subtitle && <span className="block text-[13px] text-fg-3">{subtitle}</span>}
        </span>
      </span>
      {value !== undefined && value !== null && value !== false && <span className="tnum flex-shrink-0 text-[13px] text-fg-3">{value}</span>}
    </>
  );
  const cls = "flex flex-1 min-w-0 items-center justify-between gap-3";
  return (
    <li className={clsx("flex items-center gap-3 px-4 py-3 sm:px-5", to && !shown.length && "transition-colors hover:bg-canvas")}>
      {to ? (
        <Link to={to} state={state} className={cls}>
          {body}
          {!shown.length && <ChevronRight className="h-4 w-4 flex-shrink-0 text-fg-3" />}
        </Link>
      ) : (
        <span className={cls}>{body}</span>
      )}
      {shown.length > 0 && (
        <span className="flex flex-shrink-0 items-center gap-1.5">
          {buttons.map((a) => (
            <Button key={a.label} size="sm" variant={a.danger ? "danger-ghost" : a.primary ? "dark" : "secondary"} disabled={a.disabled} onClick={a.onSelect}>
              {a.label}
            </Button>
          ))}
          {rest.length > 0 && <Menu label={sheetTitle ?? "More"} items={rest} />}
        </span>
      )}
    </li>
  );
}

type Tone = "gray" | "ok" | "warn" | "bad" | "iris";
const BADGE = { gray: "gray", ok: "green", warn: "yellow", bad: "red", iris: "blue" } as const;
export function Tag({ tone = "gray", children }: { tone?: Tone; children: ReactNode }) {
  return useIsDesktop() ? <Badge variant={BADGE[tone]}>{children}</Badge> : <Pill tone={tone}>{children}</Pill>;
}

export function Tiles({ children, columns = 4 }: { children: ReactNode; columns?: 3 | 4 }) {
  return <div className={clsx("mb-6 grid grid-cols-2 gap-2.5 md:mb-0 md:gap-3", columns === 3 ? "md:grid-cols-3" : "md:grid-cols-4")}>{children}</div>;
}

export function Tile({ label, value, hint, to, tone }: { label: string; value: ReactNode; hint?: ReactNode; to?: string; tone?: "warn" }) {
  const cls = "block rounded-card bg-white px-4 py-3 md:border md:border-line md:py-3.5";
  const body = (
    <>
      <p className="text-[13px] text-fg-3">{label}</p>
      <p className={clsx("tnum mt-0.5 text-[26px] font-semibold leading-8 tracking-[-0.01em] md:mt-1 md:text-2xl", tone === "warn" && "text-warn")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs leading-4 text-fg-3">{hint}</p>}
    </>
  );
  return to ? (
    <Link to={to} className={clsx(cls, "transition-colors active:bg-line-soft md:hover:border-line-strong")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
