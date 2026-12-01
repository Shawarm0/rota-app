import clsx from "clsx";

// Grey shapes where content is about to appear, so the page doesn't jump when it loads
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={clsx("block animate-pulse rounded-md bg-line-soft", className)} />;
}

// Rows of a list: avatar, two lines, something on the right
export function ListSkeleton({ rows = 4, avatar = true, className }: { rows?: number; avatar?: boolean; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={clsx("divide-y divide-line-soft", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-5 py-3.5">
          {avatar && <Skeleton className="h-8 w-8 flex-shrink-0 rounded-full" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={clsx("h-3.5", ["w-40", "w-32", "w-48", "w-36"][i % 4])} />
            <Skeleton className={clsx("h-3", ["w-24", "w-32", "w-20", "w-28"][i % 4])} />
          </div>
          <Skeleton className="h-7 w-16 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

// A card with a title and a few rows, for whole-page loads
export function CardSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={clsx("overflow-hidden rounded-card border border-line bg-white shadow-card", className)}>
      <div className="border-b border-line-soft px-5 py-4">
        <Skeleton className="h-4 w-32" />
      </div>
      <ListSkeleton rows={rows} />
    </div>
  );
}

// A row of stat tiles
export function StatSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-card border border-line bg-white p-4 shadow-card">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-6 w-12" />
        </div>
      ))}
    </div>
  );
}

// A grid of cells, for the calendar and rota builder
export function GridSkeleton({ rows = 5, cols = 7 }: { rows?: number; cols?: number }) {
  return (
    <div role="status" aria-label="Loading" className="grid gap-2 p-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: rows * cols }, (_, i) => (
        <Skeleton key={i} className="h-16 rounded-lg" />
      ))}
    </div>
  );
}
