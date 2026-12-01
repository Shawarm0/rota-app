import { Navigate } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { AttentionList } from "../../components/manager/AttentionList";
import { usePermissions } from "../../hooks/usePermissions";

// Everything waiting on a manager, in one place: cover, holidays and requests from other stores
export function RequestsPage() {
  const { isManager } = usePermissions();
  if (!isManager) return <Navigate to="/" replace />;

  return (
    <>
      <TopBar title="Requests" subtitle="Cover, holidays and staff asked to work at another store" />
      <div className="max-w-[880px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        <Card padding={false} className="overflow-hidden">
          <div className="pt-2" />
          <AttentionList />
        </Card>
      </div>
    </>
  );
}
