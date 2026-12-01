import { ShiftBadge } from "frontend";

export const AllStatuses = () => (
  <div style={{ display: "flex", gap: 8 }}>
    <ShiftBadge status="ASSIGNED" />
    <ShiftBadge status="ADDITIONAL" />
    <ShiftBadge status="AVAILABLE" />
  </div>
);

export const InAShiftRow = () => (
  <div style={{ width: 360 }} className="flex items-center justify-between gap-3 rounded-card border border-line bg-white px-4 py-3">
    <div className="min-w-0">
      <p className="text-sm font-medium text-fg">Alice Smith</p>
      <p className="text-[13px] text-fg-3 tnum">07:00–15:00, Skelmersdale</p>
    </div>
    <ShiftBadge status="ASSIGNED" />
  </div>
);
