import { Input } from "frontend";

export const Default = () => (
  <div style={{ width: 320 }}>
    <Input id="email" label="Email" type="email" placeholder="you@example.com" />
  </div>
);

export const ShiftTimes = () => (
  <div style={{ width: 320, display: "flex", flexDirection: "column", gap: 16 }}>
    <Input id="startTime" label="Start Time" type="time" defaultValue="09:00" />
    <Input id="endTime" label="End Time" type="time" defaultValue="17:30" />
  </div>
);

export const WithError = () => (
  <div style={{ width: 320 }}>
    <Input id="password" label="Password" type="password" defaultValue="short" error="Password must be at least 8 characters" />
  </div>
);
