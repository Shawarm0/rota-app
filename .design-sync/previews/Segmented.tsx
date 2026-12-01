import { Segmented } from "frontend";

export const WeekPicker = () => {
  const [week, setWeek] = React.useState("this");
  return (
    <Segmented
      label="Week"
      value={week}
      onChange={setWeek}
      options={[
        { value: "last", label: "Last week" },
        { value: "this", label: "This week" },
        { value: "next", label: "Next week" },
      ]}
    />
  );
};

export const ShiftStatus = () => {
  const [status, setStatus] = React.useState("ADDITIONAL");
  return (
    <Segmented
      label="Shift status"
      size="sm"
      value={status}
      onChange={setStatus}
      options={[
        { value: "ASSIGNED", label: "Assigned" },
        { value: "ADDITIONAL", label: "Additional" },
        { value: "AVAILABLE", label: "Available" },
      ]}
    />
  );
};

export const FullWidth = () => {
  const [view, setView] = React.useState("day");
  return (
    <div style={{ width: 320 }}>
      <Segmented
        label="View"
        className="w-full"
        value={view}
        onChange={setView}
        options={[
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
        ]}
      />
    </div>
  );
};
