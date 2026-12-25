import { useState } from "react";
import { Building2, Trash2, Undo2, Users } from "lucide-react";
import { AdminScreen, Item, Section } from "../../components/admin/Adaptive";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { useAdminBin, useDeleteForGood, useRestore } from "../../hooks/useAdminTools";
import { footerClass, normaliseName, roleText, whenText } from "../../lib/adminFormat";
import { confirmAction } from "../../lib/confirm";

const left = (days: number) => (days <= 1 ? "goes for good within a day" : `goes for good in ${days} days`);

// People and businesses that were deleted, for 30 days
export function AdminBinPage() {
  const { data, isLoading } = useAdminBin();
  const restore = useRestore();
  const gone = useDeleteForGood();
  const [ending, setEnding] = useState<{ id: string; name: string } | null>(null);
  const [typed, setTyped] = useState("");
  const close = () => {
    setEnding(null);
    setTyped("");
  };
  return (
    <AdminScreen title="Bin" subtitle="Anything you delete stays here for 30 days in case you want it back">
      <Section title="Businesses" icon={Building2} loading={isLoading} empty="No businesses in the bin.">
        {data?.businesses.map((b) => (
          <Item
            key={b.id}
            title={b.name}
            subtitle={`${b.people} ${b.people === 1 ? "person" : "people"} · deleted ${whenText(b.deletedAt)}${b.by ? ` by ${b.by}` : ""} · ${left(b.daysLeft)}`}
            actions={[
              { label: "Put back", icon: Undo2, primary: true, disabled: restore.isPending, onSelect: () => restore.mutate({ kind: "businesses", id: b.id }) },
              { label: "Delete for good", icon: Trash2, danger: true, onSelect: () => setEnding(b) },
            ]}
          />
        ))}
      </Section>
      <Section title="People" icon={Users} loading={isLoading} empty="No people in the bin.">
        {data?.people.map((p) => {
          const name = `${p.firstName} ${p.lastName}`;
          return (
            <Item
              key={p.id}
              leading={<Avatar firstName={p.firstName} lastName={p.lastName} />}
              title={name}
              subtitle={`${[roleText(p), p.business].filter(Boolean).join(" at ")} · deleted ${whenText(p.deletedAt)} by ${p.by} · ${left(p.daysLeft)}`}
              actions={[
                { label: "Put back", icon: Undo2, primary: true, disabled: restore.isPending, onSelect: () => restore.mutate({ kind: "people", id: p.id }) },
                {
                  label: "Delete for good",
                  icon: Trash2,
                  danger: true,
                  onSelect: () =>
                    confirmAction({ title: `Delete ${name} for good?`, body: "Their holidays, hours and pay go, and past shifts lose their name. This can't be undone.", confirmLabel: "Delete for good" }).then(
                      (ok) => ok && gone.mutate({ kind: "people", id: p.id }),
                    ),
                },
              ]}
            />
          );
        })}
      </Section>
      <Modal
        open={!!ending}
        onClose={close}
        title={`Delete ${ending?.name ?? ""} for good?`}
        footer={
          <div className={footerClass}>
            <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
            <Button
              variant="danger"
              disabled={!ending || normaliseName(typed) !== normaliseName(ending.name)}
              loading={gone.isPending}
              onClick={() => ending && gone.mutate({ kind: "businesses", id: ending.id, name: typed.trim() }, { onSuccess: close })}
            >
              Delete for good
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-fg-2">Every person, store, rota and shift in it goes now, and can't be brought back. Payments you've marked stay in your totals.</p>
          <Input id="endBusiness" label={`Type ${ending?.name ?? ""} to confirm`} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </div>
      </Modal>
    </AdminScreen>
  );
}
