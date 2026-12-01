import { useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { TopBar } from "../components/layout/TopBar";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { Spinner } from "../components/ui/Spinner";
import { EmptyState } from "../components/ui/EmptyState";
import { RoleGate } from "../components/auth/RoleGate";
import { useHolidayRequests, useRequestHoliday, useCancelHoliday, useUpdateHoliday, useDeleteHoliday, useApproveHoliday, useRejectHoliday } from "../hooks/useHolidays";
import { usePermissions } from "../hooks/usePermissions";
import { useAuthStore } from "../stores/authStore";
import { formatDate } from "../lib/dateUtils";
import { Sun, Plus, Check, X, Pencil, Trash2 } from "lucide-react";
import { Card } from "../components/ui/Card";
import { Avatar } from "../components/ui/Avatar";
import { fieldClass } from "../components/ui/styles";
import type { HolidayStatus, HolidayRequest } from "../types";

const STATUS_STYLES: Record<HolidayStatus, string> = {
  PENDING: "bg-warn-soft text-warn",
  APPROVED: "bg-ok-soft text-ok-ink",
  REJECTED: "bg-bad-soft text-bad",
  CANCELLED: "bg-line-soft text-fg-3",
};

const STATUS_LABELS: Record<HolidayStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

interface HolidayForm {
  date: string;
  days: string;
  reason: string;
}

interface EditHolidayForm {
  date: string;
  reason: string;
  status: string;
}

export function HolidaysPage() {
  const { data: requests, isLoading } = useHolidayRequests();
  const requestMutation = useRequestHoliday();
  const cancelMutation = useCancelHoliday();
  const updateMutation = useUpdateHoliday();
  const deleteMutation = useDeleteHoliday();
  const approveMutation = useApproveHoliday();
  const rejectMutation = useRejectHoliday();
  const { isAssistantManager, isManager } = usePermissions();
  const myId = useAuthStore((s) => s.user?.id);
  const [showForm, setShowForm] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<HolidayRequest | null>(null);
  const { register, handleSubmit, reset } = useForm<HolidayForm>();
  const editForm = useForm<EditHolidayForm>();

  const onSubmit = (data: HolidayForm) => {
    const days = parseInt(data.days) || 1;
    requestMutation.mutate(
      { date: data.date, days, reason: data.reason || undefined },
      { onSuccess: () => { setShowForm(false); reset(); } },
    );
  };

  const handleEdit = (req: HolidayRequest) => {
    setEditingHoliday(req);
    const dateStr = typeof req.date === "string"
      ? req.date.split("T")[0]
      : new Date(req.date).toISOString().split("T")[0];
    editForm.reset({
      date: dateStr,
      reason: req.reason || "",
      status: req.status,
    });
  };

  const onEditSubmit = (data: EditHolidayForm) => {
    if (!editingHoliday) return;
    updateMutation.mutate(
      {
        id: editingHoliday.id,
        data: {
          date: data.date,
          reason: data.reason || null,
          ...(data.status !== editingHoliday.status ? { status: data.status } : {}),
        },
      },
      { onSuccess: () => setEditingHoliday(null) },
    );
  };

  const count = requests?.length || 0;

  const groupedRequests = useMemo(() => {
    if (!requests?.length) return [];
    const groups: Record<string, { name: string; requests: HolidayRequest[] }> = {};
    for (const req of requests) {
      const key = req.userId;
      if (!groups[key]) {
        groups[key] = {
          name: req.user ? `${req.user.firstName} ${req.user.lastName}` : "",
          requests: [],
        };
      }
      groups[key].requests.push(req);
    }
    for (const g of Object.values(groups)) {
      g.requests.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }
    return Object.values(groups).sort((a, b) => a.name.localeCompare(b.name));
  }, [requests]);

  const iconButton = "h-8 w-8 px-0";

  return (
    <>
      <TopBar
        title="Holidays"
        subtitle={isLoading ? undefined : `${count} request${count !== 1 ? "s" : ""}`}
        actions={
          <RoleGate allowedRoles={["EMPLOYEE", "MANAGER"]}>
            <Button onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4" /> Request holiday
            </Button>
          </RoleGate>
        }
      />
      <div className="flex max-w-[960px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        {isLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : !requests?.length ? (
          <Card>
            <EmptyState icon={Sun} title="No holiday requests" description="Requests you make, or that your team makes, will show here." />
          </Card>
        ) : (
          groupedRequests.map((group) => (
            <Card key={group.name || "me"} padding={false} className="overflow-hidden">
              <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
                {group.name ? (
                  <>
                    <Avatar firstName={group.requests[0]?.user?.firstName} lastName={group.requests[0]?.user?.lastName} />
                    <h2 className="flex-1 text-[15px] font-semibold">{group.name}</h2>
                  </>
                ) : (
                  <h2 className="flex-1 text-[15px] font-semibold">Your requests</h2>
                )}
                <span className="tnum text-[13px] text-fg-3">
                  {group.requests.filter((r) => r.status === "PENDING").length > 0
                    ? `${group.requests.filter((r) => r.status === "PENDING").length} pending`
                    : `${group.requests.length} ${group.requests.length === 1 ? "day" : "days"}`}
                </span>
              </div>
              <ul className="divide-y divide-line-soft">
                {group.requests.map((req) => {
                  const d = new Date(req.date);
                  return (
                    <li key={req.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                      <div className="tnum flex w-11 flex-shrink-0 flex-col items-center rounded-[10px] bg-canvas py-1">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-fg-3">
                          {d.toLocaleDateString("en-GB", { month: "short" })}
                        </span>
                        <span className="text-[17px] font-semibold leading-5">{d.getDate()}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">{d.toLocaleDateString("en-GB", { weekday: "long" })}, {formatDate(req.date)}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[req.status]}`}>
                            {STATUS_LABELS[req.status]}
                          </span>
                        </div>
                        {req.reason && <p className="mt-0.5 text-[13px] text-fg-3">{req.reason}</p>}
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-1.5">
                        {/* The owner, and store managers for their own stores' staff */}
                        {isManager && req.canDecide && (
                          <>
                            {req.status !== "REJECTED" && req.status !== "CANCELLED" && (
                              <Button variant="secondary" size="sm" className={iconButton} aria-label="Reject" title="Reject"
                                onClick={() => updateMutation.mutate({ id: req.id, data: { status: "REJECTED" } })}>
                                <X className="h-4 w-4" />
                              </Button>
                            )}
                            {req.status !== "APPROVED" && req.status !== "CANCELLED" && (
                              <Button variant="dark" size="sm" className={iconButton} aria-label="Approve" title="Approve"
                                onClick={() => updateMutation.mutate({ id: req.id, data: { status: "APPROVED" } })}>
                                <Check className="h-4 w-4" strokeWidth={2.4} />
                              </Button>
                            )}
                            <Button variant="ghost" size="sm" className={iconButton} aria-label="Edit" title="Edit" onClick={() => handleEdit(req)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" className={`${iconButton} hover:bg-bad-soft hover:text-bad`} aria-label="Delete" title="Delete"
                              onClick={() => deleteMutation.mutate(req.id)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                        {/* Assistant managers can approve or reject pending requests from staff they manage */}
                        {isAssistantManager && req.canDecide && req.status === "PENDING" && (
                          <>
                            <Button variant="secondary" size="sm" className={iconButton} aria-label="Reject" title="Reject" onClick={() => rejectMutation.mutate({ id: req.id })}>
                              <X className="h-4 w-4" />
                            </Button>
                            <Button variant="dark" size="sm" className={iconButton} aria-label="Approve" title="Approve" onClick={() => approveMutation.mutate(req.id)}>
                              <Check className="h-4 w-4" strokeWidth={2.4} />
                            </Button>
                          </>
                        )}
                        <RoleGate allowedRoles={["EMPLOYEE", "MANAGER"]}>
                          {req.status === "PENDING" && req.userId === myId && (
                            <Button variant="secondary" size="sm" onClick={() => cancelMutation.mutate(req.id)}>
                              Cancel request
                            </Button>
                          )}
                        </RoleGate>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))
        )}
      </div>

      <Modal open={showForm} onClose={() => setShowForm(false)} title="Request holiday" description="Your manager will be notified">
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <Input id="date" label="First day" type="date" {...register("date", { required: true })} />
          <Select
            id="days"
            label="How many days"
            options={[
              { value: "1", label: "1 day" },
              { value: "2", label: "2 days" },
              { value: "3", label: "3 days" },
              { value: "4", label: "4 days" },
              { value: "5", label: "5 days" },
            ]}
            {...register("days")}
          />
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-fg-2">Reason (optional)</label>
            <textarea
              className={`${fieldClass} h-auto border-line-strong py-2.5`}
              rows={3}
              {...register("reason")}
            />
          </div>
          <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="secondary" type="button" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="submit" loading={requestMutation.isPending}>Send request</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!editingHoliday} onClose={() => setEditingHoliday(null)} title="Edit holiday">
        <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="flex flex-col gap-4">
          <Input id="editDate" label="Date" type="date" {...editForm.register("date", { required: true })} />
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-fg-2">Reason</label>
            <textarea
              className={`${fieldClass} h-auto min-h-[70px] resize-y border-line-strong py-2.5`}
              {...editForm.register("reason")}
            />
          </div>
          <RoleGate allowedRoles={["OWNER", "MANAGER"]}>
            <Select
              id="editStatus"
              label="Status"
              options={[
                { value: "PENDING", label: "Pending" },
                { value: "APPROVED", label: "Approved" },
                { value: "REJECTED", label: "Rejected" },
              ]}
              {...editForm.register("status")}
            />
          </RoleGate>
          {editingHoliday?.user && (
            <p className="text-[13px] text-gray-500">
              {editingHoliday.user.firstName} {editingHoliday.user.lastName}
            </p>
          )}
          <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="secondary" type="button" onClick={() => setEditingHoliday(null)}>Cancel</Button>
            <Button type="submit" loading={updateMutation.isPending}>Save</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
