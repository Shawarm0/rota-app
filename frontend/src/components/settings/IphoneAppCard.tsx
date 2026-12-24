import { useEffect, useState } from "react";
import { Card, CardHeader } from "../ui/Card";
import { Switch } from "../ui/Switch";
import { Group, Row } from "../../phone/ui";
import { toast } from "../ui/Toast";
import { askApp, type AppReminderState, type AppStatus } from "../../lib/iosApp";
import { useFeatures } from "../../hooks/useFeatures";
import { term } from "../../lib/terms";

// What only the iOS app does: a reminder to clock in on arriving for a shift, and the next-shift widget.
// Only shown inside the app.
export function IphoneAppCard({ phone }: { phone?: boolean } = {}) {
  const [reminders, setReminders] = useState<AppReminderState | null>(null);
  const [busy, setBusy] = useState(false);
  const clocks = useFeatures().has("TIMESHEETS");

  useEffect(() => {
    const check = () => askApp<AppStatus>("status").then((s) => setReminders(s.reminders)).catch(() => setReminders("off"));
    check();
    // Coming back from the phone's Settings with location changed
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      const next = await askApp<AppReminderState>("setReminders", { on });
      setReminders(next);
      if (next === "on") toast("You'll get a reminder to clock in when you arrive", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't change that", "error");
    } finally {
      setBusy(false);
    }
  };

  const fix = (reminders === "needs-always" || reminders === "denied") && (
    <>
      {reminders === "denied"
        ? "Rota isn't allowed to use your location. "
        : `To remind you on arrival, Rota needs your location even when it's closed. Until then you'll be reminded when shifts start. `}
      <button type="button" className="font-medium text-iris" onClick={() => askApp("openSettings").catch(() => {})}>
        Open Settings
      </button>{" "}
      and set Location to <span className="font-medium">Always</span>.
    </>
  );

  // The phone's page: grouped lists, as the rest of Settings is there
  if (phone)
    return (
      <>
        {clocks && (
          <Group footer={fix || `A nudge to clock in when you get to the ${term.store} for a shift, or when it starts if the ${term.store} hasn't set where it is.`}>
            <Switch size="lg" className="px-4 py-3.5" label="Clock-in reminders" checked={reminders !== null && reminders !== "off"} disabled={reminders === null || busy} onChange={toggle} />
          </Group>
        )}
        <Group header="Next shift widget" footer="Touch and hold your Home Screen or Lock Screen, tap Edit, then Add Widget, and search for Rota.">
          <Row title={clocks ? "Shows your next shift and when to clock in" : "Shows your next shift"} />
        </Group>
      </>
    );

  return (
    <Card padding={false} id="iphone" className="scroll-mt-6">
      <CardHeader title="This iPhone" subtitle="Extras that come with the Rota app." />
      <div className="divide-y divide-line-soft border-t border-line-soft">
        {clocks && (
          <div className="px-4 py-3.5 sm:px-5">
            <Switch
              label="Clock-in reminders"
              description={`A nudge to clock in when you get to the ${term.store} for a shift, or when it starts if the ${term.store} hasn't set where it is.`}
              checked={reminders !== null && reminders !== "off"}
              disabled={reminders === null || busy}
              onChange={toggle}
            />
            {(reminders === "needs-always" || reminders === "denied") && (
              <p className="mt-2 text-[13px] text-fg-2">
                {reminders === "denied"
                  ? "Rota isn't allowed to use your location. "
                  : `To remind you on arrival, Rota needs your location even when it's closed. Until then you'll be reminded when shifts start. `}
                <button type="button" className="font-medium text-iris underline underline-offset-2" onClick={() => askApp("openSettings").catch(() => {})}>
                  Open Settings
                </button>{" "}
                and set Location to <span className="font-medium">Always</span>.
              </p>
            )}
          </div>
        )}
        <div className="px-4 py-3.5 sm:px-5">
          <p className="text-sm font-medium text-fg">Next shift widget</p>
          <p className="mt-0.5 text-[13px] text-fg-3">
            Touch and hold your Home Screen or Lock Screen, tap <span className="font-medium text-fg-2">Edit</span>, then{" "}
            <span className="font-medium text-fg-2">Add Widget</span>, and search for Rota.
          </p>
        </div>
      </div>
    </Card>
  );
}
