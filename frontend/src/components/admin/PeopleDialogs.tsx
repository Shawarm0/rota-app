import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { PasswordField } from "../ui/PasswordField";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";
import { useAnnounce } from "../../hooks/useAdmin";
import { useCreateUser } from "../../hooks/useUsers";
import { footerClass } from "../../lib/adminFormat";
import { term } from "../../lib/terms";
import type { RoleChoice } from "./AdminDialogs";

export interface MessageTo {
  ids: string[];
  // "Sam Lee" or "5 people"
  name: string;
}

// A message to someone, or a few people picked from the list. It lands with their notifications.
export function MessageModal({ to, onClose, onSent }: { to: MessageTo | null; onClose: () => void; onSent?: () => void }) {
  const announce = useAnnounce();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const close = () => {
    setTitle("");
    setBody("");
    onClose();
  };
  const send = () =>
    to &&
    announce.mutate(
      { userIds: to.ids, title: title.trim(), body: body.trim() },
      {
        onSuccess: () => {
          close();
          onSent?.();
        },
      },
    );
  return (
    <Modal
      open={!!to}
      onClose={close}
      dirty={!!(title || body)}
      title={`Message ${to?.name ?? ""}`}
      description="Goes to their notifications, and their phone if they have alerts on. They can't reply."
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
          <Button type="submit" form="admin-message" loading={announce.isPending} disabled={!title.trim() || !body.trim()}>Send</Button>
        </div>
      }
    >
      <form
        id="admin-message"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Input id="messageTitle" label="Title" maxLength={80} autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} />
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg-2">Message</span>
          <textarea
            value={body}
            maxLength={500}
            rows={4}
            onChange={(e) => setBody(e.target.value)}
            className="rounded-control border border-line-strong bg-white px-3 py-2 text-sm outline-none focus:border-iris focus:ring-[3px] focus:ring-iris-tint"
          />
          <span className="text-right text-xs text-fg-3">{body.length}/500</span>
        </label>
      </form>
    </Modal>
  );
}

interface PersonForm {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

// Someone new in a business: an owner, a store's manager or an employee
export function AddPersonModal({
  open,
  business,
  onClose,
}: {
  open: boolean;
  business: { id: string; name: string; sharedStaff: boolean; stores: { id: string; name: string }[] };
  onClose: () => void;
}) {
  const createUser = useCreateUser();
  const form = useForm<PersonForm>();
  const [role, setRole] = useState<RoleChoice>("EMPLOYEE");
  const [picked, setPicked] = useState("");
  const { errors } = form.formState;
  // Owners run every store, and shared staff don't belong to one
  const needsStore = role === "MANAGER" || (role === "EMPLOYEE" && !business.sharedStaff);
  const store = business.stores.some((s) => s.id === picked) ? picked : business.stores.length === 1 ? business.stores[0].id : "";
  const close = () => {
    form.reset();
    setRole("EMPLOYEE");
    setPicked("");
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      dirty={form.formState.isDirty}
      title={`Add someone to ${business.name}`}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
          <Button type="submit" form="admin-add-person" loading={createUser.isPending} disabled={needsStore && !store}>Add</Button>
        </div>
      }
    >
      <form
        id="admin-add-person"
        className="flex flex-col gap-4"
        noValidate
        onSubmit={form.handleSubmit((d) =>
          createUser.mutate({ ...d, email: d.email.trim(), role, businessId: business.id, locationId: needsStore ? store : undefined }, { onSuccess: close }),
        )}
      >
        <Segmented<RoleChoice>
          label="Role"
          className="flex w-full"
          value={role}
          onChange={setRole}
          options={[
            { value: "EMPLOYEE", label: "Employee" },
            { value: "MANAGER", label: "Manager" },
            { value: "OWNER", label: "Owner" },
          ]}
        />
        {needsStore &&
          (business.stores.length ? (
            <Select
              id="addPersonStore"
              label={term.Store}
              value={store}
              onChange={(e) => setPicked(e.target.value)}
              options={[...(store ? [] : [{ value: "", label: `Choose ${term.aStore}` }]), ...business.stores.map((s) => ({ value: s.id, label: s.name }))]}
            />
          ) : (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn-ink">Add {term.aStore} first: everyone but an owner belongs to one.</p>
          ))}
        <div className="grid grid-cols-2 gap-3">
          <Input id="addPersonFirst" label="First name" error={errors.firstName && "Required"} {...form.register("firstName", { required: true })} />
          <Input id="addPersonLast" label="Last name" error={errors.lastName && "Required"} {...form.register("lastName", { required: true })} />
        </div>
        <Input id="addPersonEmail" label="Email" type="email" autoComplete="off" error={errors.email && "Required"} {...form.register("email", { required: true })} />
        <PasswordField
          id="addPersonPassword"
          label="Password"
          autoComplete="new-password"
          hint="Generate one and copy it, so you can send it to them"
          error={errors.password?.message}
          onGenerate={(pw) => form.setValue("password", pw, { shouldValidate: true, shouldDirty: true })}
          {...form.register("password", { required: "Required", minLength: { value: 8, message: "At least 8 characters" } })}
        />
      </form>
    </Modal>
  );
}
