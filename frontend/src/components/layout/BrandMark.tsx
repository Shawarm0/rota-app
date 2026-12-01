import clsx from "clsx";

// The Rota mark: three shift bars on an iris tile
export function BrandMark({ className, round }: { className?: string; round?: boolean }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className={clsx("flex-shrink-0", className)}>
      <rect width="28" height="28" rx={round ? 14 : 8} fill="#5b5bd6" />
      <rect x="7" y="7.5" width="14" height="3" rx="1.5" fill="#fff" />
      <rect x="7" y="12.5" width="9" height="3" rx="1.5" fill="#fff" />
      <rect x="7" y="17.5" width="11.5" height="3" rx="1.5" fill="#fff" opacity=".55" />
    </svg>
  );
}
