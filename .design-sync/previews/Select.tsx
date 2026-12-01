import { Select } from "frontend";

export const Default = () => (
  <div style={{ width: 320 }}>
    <Select id="userId" label="Employee" options={[
        { value: "", label: "Unassigned" },
        { value: "a", label: "Alice Smith" },
        { value: "b", label: "Ben Jones" },
        { value: "c", label: "Chloe Davies" },
      ]} defaultValue="a" />
  </div>
);

export const Store = () => (
  <div style={{ width: 320 }}>
    <Select
      id="location"
      label="Location"
      options={[
        { value: "Skelmersdale", label: "Skelmersdale" },
        { value: "Euxton", label: "Euxton" },
      ]}
    />
  </div>
);

export const WithError = () => (
  <div style={{ width: 320 }}>
    <Select id="role" label="Role" options={[{ value: "", label: "Choose a role" }]} error="Choose a role" />
  </div>
);
