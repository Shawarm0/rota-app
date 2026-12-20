import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Card, CardHeader } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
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
export function PlaceWordCard() {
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

  const sample = picked ?? current;
  return (
    <Card padding={false} id="business" className="scroll-mt-6">
      <CardHeader title="Your business" subtitle={`What ${business?.name || "your business"} calls its places of work. Everyone in the business sees this word.`} />
      <div className="space-y-4 px-4 pb-5 sm:px-5">
        <div role="radiogroup" aria-label="What you call your places of work" className="flex flex-wrap gap-1.5">
          {[...PLACE_PRESETS.map((p) => ({ value: p.one, label: p.many[0].toUpperCase() + p.many.slice(1) })), { value: "other", label: "Something else" }].map((o) => (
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
          For example: “All {sample.many.toLowerCase()}”, “Add {a(sample.one)} {sample.one.toLowerCase()}”, “{sample.one[0].toUpperCase() + sample.one.slice(1).toLowerCase()} manager”.
        </p>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[12px] text-fg-3">The app reloads once to use the new word.</p>
          <Button variant="dark" disabled={!changed} loading={save.isPending} onClick={() => picked && save.mutate(picked)}>
            Save
          </Button>
        </div>
      </div>
    </Card>
  );
}
