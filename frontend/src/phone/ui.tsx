import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, ChevronsUpDown, Eye, EyeOff, Search, X } from "lucide-react";
import clsx from "clsx";
import { previousPageName, useGoBack, usePageName } from "./nav";

// The phone's own screens: a large title that tucks into the top bar as the page scrolls, grouped
// lists whose rows open pages, and actions in the top corner or a bar at the bottom. The desktop
// site never shows these.

export interface BackTo {
  // Where back goes when the page was opened directly (a link or a notification)
  to: string;
  // That page's name, beside the arrow. Opened from another page, the arrow names that one instead.
  label: string;
}

// Whether the element has scrolled up under the top bar. `still` until it's first known, so a page gone
// back to partway down has its title in the bar from the start, rather than fading in.
export function useScrolledPast(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [{ past, still }, set] = useState({ past: false, still: true });
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    set({ past: el.getBoundingClientRect().bottom <= 56, still: true });
    const watch = new IntersectionObserver(([e]) => set({ past: !e.isIntersecting, still: false }), { rootMargin: "-56px 0px 0px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [enabled]);
  return { ref, past, still };
}

export function BackButton({ back }: { back: BackTo }) {
  const goBack = useGoBack(back.to);
  // Read once: the page behind doesn't change while this one is open
  const [label] = useState(() => previousPageName() ?? back.label);
  return (
    <button type="button" onClick={goBack} className="-ml-2 flex h-11 min-w-11 items-center gap-0.5 pr-2 text-[17px] text-iris" aria-label={`Back to ${label}`}>
      <ChevronLeft className="h-[26px] w-[26px] flex-shrink-0" strokeWidth={2.2} />
      <span className="max-w-[9rem] truncate">{label}</span>
    </button>
  );
}

// Text or an icon in the top bar's corners, e.g. Edit, Save or +
export function BarButton({
  children,
  onClick,
  to,
  label,
  strong,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  to?: string;
  label?: string;
  strong?: boolean;
  disabled?: boolean;
}) {
  const cls = clsx(
    "flex h-11 min-w-11 items-center justify-center px-1 text-[17px] text-iris disabled:text-fg-3 [&_svg]:h-6 [&_svg]:w-6",
    strong && "font-semibold",
  );
  if (to)
    return (
      <Link to={to} className={cls} aria-label={label}>
        {children}
      </Link>
    );
  return (
    <button type="button" onClick={onClick} className={cls} aria-label={label} disabled={disabled}>
      {children}
    </button>
  );
}

// The bar across the top: back or another action on the left, the title once it's scrolled up, an
// action on the right
export function PhoneNavBar({ title, showTitle, still, left, right }: { title?: ReactNode; showTitle: boolean; still?: boolean; left?: ReactNode; right?: ReactNode }) {
  return (
    <div
      className={clsx(
        "sticky top-0 z-30 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-4 pt-[env(safe-area-inset-top)]",
        !still && "transition-colors duration-150",
        showTitle ? "border-b border-line/70 bg-canvas/85 backdrop-blur-xl" : "border-b border-transparent",
      )}
    >
      <div className="flex min-h-11 min-w-0 items-center justify-start">{left}</div>
      <div
        // Hidden, it takes no room, so a long back label isn't cut short for nothing
        className={clsx("truncate text-center text-[17px] font-semibold", !still && "transition-opacity duration-150", showTitle ? "max-w-[60vw] px-2 opacity-100" : "w-0 opacity-0")}
        aria-hidden={!showTitle}
      >
        {title}
      </div>
      <div className="flex min-h-11 min-w-0 items-center justify-end gap-1">{right}</div>
    </div>
  );
}

// The page's big title, with an optional line above (a date) and below (a count)
export function LargeTitle({ title, eyebrow, subtitle, innerRef }: { title: ReactNode; eyebrow?: ReactNode; subtitle?: ReactNode; innerRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={innerRef} className="px-4 pb-3 pt-1">
      {eyebrow && <p className="text-[13px] font-medium text-fg-3">{eyebrow}</p>}
      <h1 className="text-[30px] font-bold leading-[36px] tracking-[-0.02em] text-fg">{title}</h1>
      {subtitle && <p className="mt-0.5 text-[15px] text-fg-3">{subtitle}</p>}
    </div>
  );
}

interface PhonePageProps {
  title: string;
  // A big title under the bar (lists), or the title in the bar from the start (a page you open from a list)
  large?: boolean;
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  back?: BackTo;
  // In the top bar's corners; `left` only when there's no back
  left?: ReactNode;
  right?: ReactNode;
  // Under the title: search, or a switch between views
  header?: ReactNode;
  // Instead of a big title: a picture and name at the top, as on a contact card. The bar shows the
  // title once it has scrolled away.
  hero?: ReactNode;
  // A bar fixed above the tab bar, for the page's main action
  bottom?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function PhonePage({ title, large: largeTitle = true, eyebrow, subtitle, back, left, right, header, hero, bottom, children, className }: PhonePageProps) {
  usePageName(title);
  const large = largeTitle && !hero;
  const { ref, past, still } = useScrolledPast(large || !!hero);
  return (
    <div className="min-h-full">
      <PhoneNavBar title={title} showTitle={large || hero ? past : true} still={still} left={back ? <BackButton back={back} /> : left} right={right} />
      {large && <LargeTitle innerRef={ref} title={title} eyebrow={eyebrow} subtitle={subtitle} />}
      {hero && (
        <div ref={ref} className="px-4 pt-1">
          {hero}
        </div>
      )}
      {header && <div className={clsx("px-4 pb-3", !large && "pt-3")}>{header}</div>}
      <div className={clsx("px-4", !large && !header && "pt-3", bottom ? "pb-28" : "pb-6", className)}>{children}</div>
      {bottom && <BottomBar>{bottom}</BottomBar>}
    </div>
  );
}

// Fixed above the tab bar (whichever is showing: the web's or the iPhone app's). Drawn outside the
// page so it stays put while the page slides in.
export function BottomBar({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="fixed inset-x-0 bottom-[var(--phone-tabbar,0px)] z-40 border-t border-line bg-canvas/90 px-4 py-2.5 backdrop-blur-xl md:hidden">
      <div className="flex gap-2.5 [&>*]:flex-1">{children}</div>
    </div>,
    document.body,
  );
}

// A big, full-width action for the bottom bar or the end of a page
export function BigButton({
  children,
  onClick,
  tone = "dark",
  disabled,
  loading,
  type = "button",
  form,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "dark" | "iris" | "plain" | "danger";
  disabled?: boolean;
  loading?: boolean;
  type?: "button" | "submit";
  form?: string;
}) {
  return (
    <button
      type={type}
      form={form}
      onClick={onClick}
      disabled={disabled || loading}
      className={clsx(
        "flex h-12 items-center justify-center gap-2 rounded-[13px] px-4 text-[16px] font-semibold transition-opacity disabled:opacity-50",
        tone === "dark" && "bg-ink text-white",
        tone === "iris" && "bg-iris text-white",
        tone === "plain" && "border border-line-strong bg-white text-fg",
        tone === "danger" && "border border-line-strong bg-white text-bad",
      )}
    >
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />}
      {children}
    </button>
  );
}

// A titled list of rows on a white card, as in iPhone settings
export function Group({ header, footer, children, className }: { header?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("mb-6", className)}>
      {header && <h2 className="px-4 pb-1.5 text-[13px] font-medium text-fg-3">{header}</h2>}
      <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[13px] leading-[18px] text-fg-3">{footer}</p>}
    </section>
  );
}

// A heading between rows of a long list (a day, a week)
export function ListHeading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pb-1.5 pt-1">
      <h2 className="text-[15px] font-semibold text-fg">{children}</h2>
      {right && <span className="tnum text-[13px] text-fg-3">{right}</span>}
    </div>
  );
}

interface RowProps {
  to?: string;
  state?: unknown;
  onClick?: () => void;
  icon?: ComponentType<{ className?: string; strokeWidth?: number }>;
  // Something drawn on the left instead of an icon: an avatar, a date
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  // On the right: the current setting, a time, a status
  value?: ReactNode;
  chevron?: boolean;
  tone?: "default" | "danger" | "accent";
  // Centred text, for actions like Log out
  center?: boolean;
  disabled?: boolean;
  className?: string;
  label?: string;
}

// One row of a list; a link or button when it does something
export function Row({ to, state, onClick, icon: Icon, leading, title, subtitle, value, chevron, tone = "default", center, disabled, className, label }: RowProps) {
  const pressable = !!(to || onClick) && !disabled;
  const showChevron = chevron ?? (!!to && !center);
  const body = (
    <>
      {Icon && <Icon className={clsx("h-[22px] w-[22px] flex-shrink-0", tone === "danger" ? "text-bad" : "text-iris")} strokeWidth={1.9} />}
      {leading}
      <span className={clsx("min-w-0 flex-1", center && "text-center")}>
        <span className={clsx("block text-[16px] leading-[21px]", tone === "danger" ? "text-bad" : tone === "accent" ? "text-iris" : "text-fg")}>{title}</span>
        {subtitle && <span className="mt-0.5 block text-[13px] leading-[18px] text-fg-3">{subtitle}</span>}
      </span>
      {value !== undefined && value !== null && value !== false && <span className="tnum flex-shrink-0 text-right text-[15px] text-fg-3">{value}</span>}
      {showChevron && <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />}
    </>
  );
  const cls = clsx(
    "flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left",
    pressable && "transition-colors active:bg-line-soft",
    disabled && "opacity-50",
    className,
  );
  if (to && !disabled)
    return (
      <Link to={to} state={state} className={cls} aria-label={label}>
        {body}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls} disabled={disabled} aria-label={label}>
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}

// Search as on iPhone: a grey field under the title
export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-fg-3" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        className="h-10 w-full rounded-[11px] bg-[#e9ebef] pl-9 pr-9 text-[16px] text-fg outline-none placeholder:text-fg-3 focus:ring-2 focus:ring-iris-tint [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-fg-3">
          <X className="h-4 w-4 rounded-full bg-fg-3 p-0.5 text-white" strokeWidth={3} />
        </button>
      )}
    </div>
  );
}

// A whole-page message for an empty list
export function PhoneEmpty({ icon: Icon, title, children }: { icon: ComponentType<{ className?: string }>; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <Icon className="h-10 w-10 text-fg-3/60" />
      <h2 className="mt-3 text-[17px] font-semibold text-fg">{title}</h2>
      {children && <div className="mt-1 max-w-[18rem] text-[15px] text-fg-3">{children}</div>}
    </div>
  );
}

// Grey rows while a list loads
export function PhoneLoading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5">
          <span className="h-9 w-9 animate-pulse rounded-full bg-line-soft" />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-2/5 animate-pulse rounded bg-line-soft" />
            <span className="block h-3 w-3/5 animate-pulse rounded bg-line-soft" />
          </span>
        </div>
      ))}
    </div>
  );
}

// A date as a small block: weekday over the day number (today in the accent colour)
export function DateBlock({ date, tone = "default" }: { date: Date; tone?: "default" | "today" | "warn" }) {
  return (
    <span
      className={clsx(
        "tnum flex w-11 flex-shrink-0 flex-col items-center rounded-[10px] py-1",
        tone === "today" ? "bg-iris text-white" : tone === "warn" ? "bg-warn-soft text-warn-ink" : "bg-canvas text-fg",
      )}
    >
      <span className={clsx("text-[11px] font-semibold uppercase", tone === "today" ? "text-white/80" : tone === "warn" ? "" : "text-fg-3")}>
        {date.toLocaleDateString("en-GB", { weekday: "short" })}
      </span>
      <span className="text-[17px] font-semibold leading-5">{date.getDate()}</span>
    </span>
  );
}

// A small coloured label, e.g. a request's status
export function Pill({ children, tone = "gray" }: { children: ReactNode; tone?: "gray" | "warn" | "ok" | "bad" | "iris" }) {
  return (
    <span
      className={clsx(
        "inline-flex flex-shrink-0 items-center rounded-full px-2 py-0.5 text-[12px] font-semibold",
        tone === "gray" && "bg-line-soft text-fg-2",
        tone === "warn" && "bg-warn-soft text-warn-ink",
        tone === "ok" && "bg-ok-soft text-ok-ink",
        tone === "bad" && "bg-bad-soft text-bad",
        tone === "iris" && "bg-iris-soft text-iris-ink",
      )}
    >
      {children}
    </span>
  );
}

// A row whose value is picked from a list: the phone's own picker opens when it's tapped
export function PickerRow({
  id,
  title,
  subtitle,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string;
  title: ReactNode;
  subtitle?: ReactNode;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const shown = options.find((o) => o.value === value)?.label ?? "";
  return (
    <div className={clsx("relative flex min-h-[50px] items-center gap-3 px-4 py-2.5 transition-colors has-[select:active]:bg-line-soft", disabled && "opacity-50")}>
      <span className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[16px] leading-[21px] text-fg">
          {title}
        </label>
        {subtitle && <span className="mt-0.5 block text-[13px] leading-[18px] text-fg-3">{subtitle}</span>}
      </span>
      <span className="tnum flex flex-shrink-0 items-center gap-1 text-[15px] text-fg-3" aria-hidden="true">
        {shown}
        <ChevronsUpDown className="h-4 w-4 text-fg-3/70" strokeWidth={2.2} />
      </span>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// A text field as a row of a list: its name on the left, what's typed on the right
export function FieldRow({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  autoComplete,
  inputMode,
  maxLength,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email" | "tel" | "password";
  placeholder?: string;
  autoComplete?: string;
  inputMode?: "text" | "tel" | "email" | "numeric" | "decimal";
  maxLength?: number;
  autoFocus?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  return (
    <label className="flex min-h-[50px] items-center gap-3 pl-4 pr-2">
      <span className="w-[7.5rem] flex-shrink-0 text-[16px] text-fg">{label}</span>
      <input
        type={isPassword && !shown ? "password" : isPassword ? "text" : type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        autoFocus={autoFocus}
        className="h-[50px] min-w-0 flex-1 bg-transparent pr-2 text-[16px] text-fg outline-none placeholder:text-fg-3/80"
      />
      {isPassword && (
        <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? "Hide password" : "Show password"} className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-fg-3">
          {shown ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
        </button>
      )}
    </label>
  );
}
