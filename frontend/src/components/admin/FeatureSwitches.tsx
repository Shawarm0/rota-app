import { Switch } from "../ui/Switch";
import { FEATURES, type Feature } from "../../lib/features";

// The extras on a business's plan, each with its own switch
export function FeatureSwitches({
  value,
  onChange,
  disabled,
  phone,
  planned,
}: {
  value: string[];
  onChange: (features: Feature[]) => void;
  disabled?: boolean;
  phone?: boolean;
  // Their plan: what it includes can't be switched off here, only added to
  planned?: { name: string; features: string[] };
}) {
  return (
    <div className="divide-y divide-line-soft">
      {FEATURES.map((f) => (
        <Switch
          key={f.id}
          size={phone ? "lg" : "md"}
          className={phone ? "px-4 py-3" : "py-3"}
          label={f.label}
          description={planned?.features.includes(f.id) ? `Included in ${planned.name}` : f.hint}
          checked={value.includes(f.id)}
          disabled={disabled || planned?.features.includes(f.id)}
          onChange={(on) => onChange(FEATURES.map((x) => x.id).filter((id) => (id === f.id ? on : value.includes(id))))}
        />
      ))}
    </div>
  );
}
