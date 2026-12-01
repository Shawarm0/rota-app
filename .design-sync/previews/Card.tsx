import { Card, CardHeader, Button, Badge } from "frontend";

export const Basic = () => (
  <Card style={{ width: 360 }}>
    <p className="text-[15px] font-semibold text-fg">Skelmersdale</p>
    <p className="text-[13px] text-fg-3">8 staff, 42 hours this week</p>
  </Card>
);

export const WithHeader = () => (
  <Card padding={false} style={{ width: 460 }}>
    <CardHeader
      title="Businesses"
      subtitle="Everyone using Rota"
      divided
      actions={
        <Button size="sm">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
          New business
        </Button>
      }
    />
    <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-line">
      <div>
        <p className="text-sm font-medium text-fg">Family Stores</p>
        <p className="text-[13px] text-fg-3">Owner: Sam Carter, 11 people</p>
      </div>
      <Badge variant="green">Active</Badge>
    </div>
    <div className="flex items-center justify-between gap-3 px-5 py-3">
      <div>
        <p className="text-sm font-medium text-fg">Other Co</p>
        <p className="text-[13px] text-fg-3">Owner: Olga Other, 1 person</p>
      </div>
      <Badge variant="gray">Trial</Badge>
    </div>
  </Card>
);

export const Stat = () => (
  <Card style={{ width: 220 }}>
    <p className="text-[13px] font-medium text-fg-3">Hours this week</p>
    <p className="mt-1 text-2xl font-semibold text-fg tnum">312.5</p>
    <p className="mt-1 text-[13px] text-ok">+18 on last week</p>
  </Card>
);
