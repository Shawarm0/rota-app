import { useState } from "react";
import { LogOut, MessageSquare, UserCheck, UserX } from "lucide-react";
import type { MenuItem } from "../ui/Menu";
import { MessageModal, type MessageTo } from "./PeopleDialogs";
import { useBulkPeople } from "../../hooks/useAdmin";
import { confirmAction } from "../../lib/confirm";
import type { BulkAction } from "../../api/admin.api";

export interface Picked {
  id: string;
  firstName: string;
  lastName: string;
  active?: boolean;
}

// People ticked in a list, and what can be done to all of them at once. Shared by desktop and phone.
export function useBulkActions(everyone: Picked[]) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<MessageTo | null>(null);
  const bulk = useBulkPeople();
  const clear = () => setIds(new Set());
  // Anyone since deleted drops out
  const picked = everyone.filter((p) => ids.has(p.id));

  const names = (people: Picked[]) => {
    const shown = people.slice(0, 4).map((p) => `${p.firstName} ${p.lastName}`);
    return people.length > shown.length ? `${shown.join(", ")} and ${people.length - shown.length} more` : new Intl.ListFormat("en-GB").format(shown);
  };
  const count = (people: Picked[]) => (people.length === 1 ? `${people[0].firstName} ${people[0].lastName}` : `${people.length} people`);

  const ask = (action: BulkAction, people: Picked[], title: string, body: string, confirmLabel: string) =>
    confirmAction({ title, body: `${names(people)}. ${body}`, confirmLabel, tone: action === "reactivate" ? "default" : undefined }).then(
      (ok) => ok && bulk.mutate({ ids: people.map((p) => p.id), action }, { onSuccess: clear }),
    );

  const active = picked.filter((p) => p.active);
  const inactive = picked.filter((p) => !p.active);
  const items: MenuItem[] = [
    { label: "Send a message", icon: MessageSquare, onSelect: () => setMessage({ ids: active.map((p) => p.id), name: count(active) }), hidden: !active.length },
    {
      label: "Sign out of every device",
      icon: LogOut,
      hidden: !active.length,
      onSelect: () => ask("sign-out", active, `Sign ${count(active)} out?`, "They go back to the sign-in page. Passwords don't change.", "Sign out"),
    },
    {
      label: "Reactivate",
      icon: UserCheck,
      hidden: !inactive.length,
      onSelect: () => ask("reactivate", inactive, `Reactivate ${count(inactive)}?`, "They can sign in again with the password they had.", "Reactivate"),
    },
    {
      label: "Deactivate",
      icon: UserX,
      danger: true,
      hidden: !active.length,
      onSelect: () => ask("deactivate", active, `Deactivate ${count(active)}?`, "They're signed out and can't sign back in, and their coming shifts open up for others.", "Deactivate"),
    },
  ];

  return {
    picked,
    has: (id: string) => ids.has(id),
    toggle: (id: string) =>
      setIds((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    // Ticks everyone shown, or unticks them if they already are
    toggleAll: (shown: { id: string }[]) =>
      setIds((prev) => {
        const next = new Set(prev);
        const all = shown.every((p) => next.has(p.id));
        shown.forEach((p) => (all ? next.delete(p.id) : next.add(p.id)));
        return next;
      }),
    clear,
    items,
    busy: bulk.isPending,
    dialogs: <MessageModal to={message} onClose={() => setMessage(null)} onSent={clear} />,
  };
}
