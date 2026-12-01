import clsx from "clsx";
import { usePermissions } from "../../hooks/usePermissions";
import { openPerson } from "../../lib/overlays";

// A person's name that opens their details for managers, and stays plain text for everyone else
export function PersonLink({ userId, children, className }: { userId?: string | null; children: React.ReactNode; className?: string }) {
  const { canManageStaff } = usePermissions();
  if (!userId || !canManageStaff) return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openPerson(userId);
      }}
      className={clsx("max-w-full truncate text-left underline-offset-2 hover:underline", className)}
    >
      {children}
    </button>
  );
}
