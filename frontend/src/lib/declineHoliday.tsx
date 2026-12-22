import { confirmAction } from "./confirm";
import { fieldClass } from "../components/ui/styles";

// Declining a holiday, with room to say why; they're told the reason. Resolves to null if the manager
// changes their mind, otherwise the reason (which can be empty).
export async function askDeclineReason(who: string, when: string): Promise<string | null> {
  let reason = "";
  const ok = await confirmAction({
    title: `Decline ${who}'s holiday?`,
    tone: "default",
    confirmLabel: "Decline",
    cancelLabel: "Keep waiting",
    body: (
      <>
        <p>{when}</p>
        <label className="mt-3 block text-[13px] font-medium text-fg-2">
          Reason (optional)
          <input
            maxLength={200}
            placeholder="e.g. Two people are already off"
            className={`${fieldClass} mt-1.5 border-line-strong font-normal`}
            onChange={(e) => (reason = e.target.value)}
          />
        </label>
        <p className="mt-1.5 text-[13px] text-fg-3">They'll see this with the decision.</p>
      </>
    ),
  });
  return ok ? reason.trim() : null;
}
