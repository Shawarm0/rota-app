import { Button } from "frontend";

export const Primary = () => <Button>Publish rota</Button>;

export const Variants = () => (
  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
    <Button variant="primary">Publish rota</Button>
    <Button variant="dark">Approve</Button>
    <Button variant="secondary">Cancel</Button>
    <Button variant="ghost">View all</Button>
    <Button variant="danger">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
      Delete
    </Button>
    <Button variant="danger-ghost">Delete shift</Button>
  </div>
);

export const Sizes = () => (
  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
    <Button size="sm">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
      Add shift
    </Button>
    <Button size="md">Save</Button>
    <Button size="lg">Sign in</Button>
  </div>
);

export const States = () => (
  <div style={{ display: "flex", gap: 10 }}>
    <Button loading>Saving</Button>
    <Button variant="secondary" disabled>Delete selected</Button>
  </div>
);
