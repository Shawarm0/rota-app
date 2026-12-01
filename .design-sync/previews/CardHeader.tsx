import { Card, CardHeader, Button } from "frontend";

export const TitleAndActions = () => (
  <Card padding={false} style={{ width: 480 }}>
    <CardHeader
      title="Today at Kingsway"
      subtitle="Tuesday 3 December, 6 people working"
      actions={
        <>
          <Button size="sm" variant="secondary">Open rota</Button>
          <Button size="sm">Add shift</Button>
        </>
      }
    />
    <div className="px-5 pb-4 text-[13px] text-fg-2">Opening 07:00, closing 22:00.</div>
  </Card>
);

export const Divided = () => (
  <Card padding={false} style={{ width: 480 }}>
    <CardHeader title="Needs your attention" subtitle="3 requests waiting" divided />
    <div className="px-5 py-3 text-sm text-fg border-b border-line">Priya Shah asked for Saturday off</div>
    <div className="px-5 py-3 text-sm text-fg border-b border-line">Open shift on Friday 17:00–22:00</div>
    <div className="px-5 py-3 text-sm text-fg">Sam Okafor wants to cover at Skelmersdale</div>
  </Card>
);

export const TitleOnly = () => (
  <Card padding={false} style={{ width: 480 }}>
    <CardHeader title="Hours by employee" />
    <div className="px-5 pb-4 text-[13px] text-fg-3">Pick a week to see hours.</div>
  </Card>
);
