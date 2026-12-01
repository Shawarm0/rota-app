import { Spinner } from "frontend";

export const Sizes = () => (
  <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
    <Spinner size="sm" />
    <Spinner size="md" />
    <Spinner size="lg" />
  </div>
);

export const InACard = () => (
  <div style={{ width: 320 }} className="flex justify-center rounded-lg border border-gray-200 bg-white py-8">
    <Spinner />
  </div>
);
