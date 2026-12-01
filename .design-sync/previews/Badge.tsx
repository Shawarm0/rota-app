import { Badge } from "frontend";

export const Roles = () => (
  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
    <Badge variant="purple">Owner</Badge>
    <Badge variant="blue">Store Manager</Badge>
    <Badge variant="gray">Employee</Badge>
  </div>
);

export const Statuses = () => (
  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
    <Badge variant="green">Approved</Badge>
    <Badge variant="yellow">Pending</Badge>
    <Badge variant="red">Disabled</Badge>
  </div>
);
