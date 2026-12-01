import { Avatar } from "frontend";

export const People = () => (
  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
    <Avatar firstName="Sam" lastName="Okafor" />
    <Avatar firstName="Priya" lastName="Shah" />
    <Avatar firstName="Olga" lastName="Novak" />
    <Avatar firstName="Tom" lastName="Reid" />
    <Avatar firstName="Lovin" lastName="Sharma" self />
  </div>
);

export const Sizes = () => (
  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
    <Avatar firstName="Priya" lastName="Shah" size="xs" />
    <Avatar firstName="Priya" lastName="Shah" size="sm" />
    <Avatar firstName="Priya" lastName="Shah" size="md" />
    <Avatar firstName="Priya" lastName="Shah" size="lg" />
  </div>
);

export const WithName = () => (
  <div className="flex items-center gap-3" style={{ width: 260 }}>
    <Avatar firstName="Sam" lastName="Okafor" size="lg" />
    <div className="min-w-0">
      <p className="text-sm font-medium text-fg">Sam Okafor</p>
      <p className="text-[13px] text-fg-3">Store manager, Kingsway</p>
    </div>
  </div>
);
