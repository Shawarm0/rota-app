import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Card, CardHeader } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Switch } from "../ui/Switch";
import { confirmAction } from "../../lib/confirm";
import { term } from "../../lib/terms";
import { toast } from "../ui/Toast";
import client from "../../api/client";
import { useAuthStore } from "../../stores/authStore";
import { PLACE_PRESETS, adoptPlaceWords, placeWordsOf, type PlaceWords } from "../../lib/terms";

const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string; details?: { message?: string }[] } } } })?.response?.data?.error?.details?.[0]?.message ||
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ||
  fallback;

const a = (w: string) => (/^[aeiou]/i.test(w) && !/^(uni|use|eu|one)/i.test(w) ? "an" : "a");

// Owners: what the business calls its places of work. Construction firms have sites, chains have
// branches, and so on. The word is used everywhere: screens, messages, PDFs and exports.
// The choice and its saving, shared by this card and the phone's Your business page
export function usePlaceWordSettings() {
  const business = useAuthStore((s) => s.user?.business);
  const current = placeWordsOf(business);
  const preset = PLACE_PRESETS.find((p) => p.one === current.one && p.many === current.many);
  const [choice, setChoice] = useState<string>(preset ? preset.one : "other");
  const [one, setOne] = useState(preset ? "" : current.one);
  const [many, setMany] = useState(preset ? "" : current.many);
  const picked: PlaceWords | null =
    choice === "other" ? (one.trim() && many.trim() ? { one: one.trim(), many: many.trim() } : null) : PLACE_PRESETS.find((p) => p.one === choice)!;
  const changed = !!picked && (picked.one !== current.one || picked.many !== current.many);

  const save = useMutation({
    mutationFn: async (words: PlaceWords) => {
      const { data } = await client.patch("/business/place-word", { words: words.one === "store" && words.many === "stores" ? null : words });
      return data as { id: string; name: string; placeWord: string | null; placeWordPlural: string | null };
    },
    onSuccess: (b) => {
      useAuthStore.getState().setUser({ ...useAuthStore.getState().user!, business: b });
      // Reloads the app so every screen picks the word up
      adoptPlaceWords(placeWordsOf(b));
    },
    onError: (err) => toast(errorText(err, "Couldn't save that"), "error"),
  });

  // Staff who work across every site instead of belonging to one
  const shared = !!business?.sharedStaff;
  const setShared = useMutation({
    mutationFn: async (on: boolean) => {
      const { data } = await client.patch("/business/shared-staff", { sharedStaff: on });
      return data as { business: NonNullable<typeof business>; freed: number; approved: number };
    },
    onSuccess: ({ business: b, freed, approved }, on) => {
      useAuthStore.getState().setUser({ ...useAuthStore.getState().user!, business: b });
      toast(
        on
          ? `Staff now work across every ${term.store}.${freed ? ` ${freed} ${freed === 1 ? "employee" : "employees"} no longer ${freed === 1 ? "has" : "have"} a home ${term.store}.` : ""}${approved ? ` ${approved} waiting ${approved === 1 ? "request was" : "requests were"} approved.` : ""}`
          : `Staff belong to one ${term.store} again. Give each person a home ${term.store} on Employees.`,
        "success",
      );
    },
    onError: (err) => toast(errorText(err, "Couldn't change that"), "error"),
  });
  const toggleShared = async (on: boolean) => {
    if (
      on &&
      !(await confirmAction({
        title: `Staff work across every ${term.store}?`,
        body: `Employees stop belonging to one ${term.store}: their home ${term.store} and "also works at" are cleared, and any ${term.store}'s rota can include them without asking. Managers and assistant managers keep the ${term.store} they look after. Categories you add become business-wide.`,
        confirmLabel: "Turn on",
      }))
    )
      return;
    setShared.mutate(on);
  };

  const sample = picked ?? current;
  return { business, current, choice, setChoice, one, setOne, many, setMany, picked, changed, save, shared, setShared, toggleShared, sample };
}

// What the word looks like in use: "All sites", "Add a site", "Site manager"
export const placeWordExample = (w: PlaceWords) =>
  `“All ${w.many.toLowerCase()}”, “Add ${a(w.one)} ${w.one.toLowerCase()}”, “${w.one[0].toUpperCase() + w.one.slice(1).toLowerCase()} manager”`;

export const PLACE_CHOICES = [...PLACE_PRESETS.map((p) => ({ value: p.one, label: p.many[0].toUpperCase() + p.many.slice(1) })), { value: "other", label: "Something else" }];

export function PlaceWordCard() {
  const { business, choice, setChoice, one, setOne, many, setMany, picked, changed, save, shared, setShared, toggleShared, sample } = usePlaceWordSettings();
  return (
    <Card padding={false} id="business" className="scroll-mt-6">
      <CardHeader title="Your business" subtitle={`What ${business?.name || "your business"} calls its places of work. Everyone in the business sees this word.`} />
      <div className="space-y-4 px-4 pb-5 sm:px-5">
        <div role="radiogroup" aria-label="What you call your places of work" className="flex flex-wrap gap-1.5">
          {PLACE_CHOICES.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={choice === o.value}
              onClick={() => setChoice(o.value)}
              className={clsx(
                "h-8 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
                choice === o.value ? "border-iris bg-iris-soft text-iris-ink" : "border-line-strong bg-white text-fg-2 hover:border-fg-3",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        {choice === "other" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input id="placeOne" label="One" placeholder="e.g. depot" value={one} onChange={(e) => setOne(e.target.value)} maxLength={30} />
            <Input id="placeMany" label="More than one" placeholder="e.g. depots" value={many} onChange={(e) => setMany(e.target.value)} maxLength={30} />
          </div>
        )}
        <p className="rounded-control bg-canvas px-3 py-2.5 text-[13px] text-fg-2">
          For example: {placeWordExample(sample)}.
        </p>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[12px] text-fg-3">The app reloads once to use the new word.</p>
          <Button variant="dark" disabled={!changed} loading={save.isPending} onClick={() => picked && save.mutate(picked)}>
            Save
          </Button>
        </div>
      </div>
      <div className="border-t border-line-soft px-4 py-4 sm:px-5">
        <Switch
          checked={shared}
          disabled={setShared.isPending}
          onChange={toggleShared}
          label={`Staff work across every ${term.store}`}
          description={
            shared
              ? `Employees belong to the business, not one ${term.store}. Any ${term.store}'s rota can include them, with no approval needed.`
              : `Off: each employee has a home ${term.store}, and working at another needs their manager's OK. Turn on if people move between ${term.stores}, like a building firm's sites.`
          }
        />
      </div>
    </Card>
  );
}
