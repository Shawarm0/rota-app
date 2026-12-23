import { useEffect, useState } from "react";
import { useForm, type UseFormRegister } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { compactFieldClass } from "../../components/ui/styles";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { PasswordField } from "../../components/ui/PasswordField";
import { toast } from "../../components/ui/Toast";
import { confirmAction } from "../../lib/confirm";
import { useCreateUser, useResetPassword } from "../../hooks/useUsers";
import { useDeleteBusiness, useBusinessActivity, useDeleteBusinessActivity, useRenameBusiness } from "../../hooks/useBusinesses";
import type { BusinessSummary } from "../../api/business.api";
import * as userApi from "../../api/user.api";
import { describeActivity, formatActivityDate, formatActivityTime } from "../../lib/activity";
import { useSetRole } from "../../hooks/useAdmin";
import { footerClass, normaliseName } from "../../lib/adminFormat";
import { Trash2 } from "lucide-react";
import { term } from "../../lib/terms";

export interface OwnerForm {
  // Business name, only used when creating a new business
  name?: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}


export function OwnerFields({ register }: { register: UseFormRegister<OwnerForm> }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Input id="ownerFirstName" label="First name" {...register("firstName", { required: true })} />
        <Input id="ownerLastName" label="Last name" {...register("lastName", { required: true })} />
      </div>
      <Input id="ownerEmail" label="Email" type="email" {...register("email", { required: true })} />
      <PasswordField id="ownerPassword" label="Password" autoComplete="new-password" hint="At least 8 characters" {...register("password", { required: true, minLength: 8 })} />
    </>
  );
}

// A business's activity log, where entries can be ticked and deleted, or the whole log cleared
// Adds an owner to a business that has none, or another one
export function AddOwnerModal({ business, onClose }: { business: { id: string; name: string } | null; onClose: () => void }) {
  const createUser = useCreateUser();
  const ownerForm = useForm<OwnerForm>();
  return (
    <Modal
      open={!!business}
      onClose={onClose}
      dirty={ownerForm.formState.isDirty}
      title={`Add owner · ${business?.name ?? ""}`}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="admin-add-owner" loading={createUser.isPending}>Add owner</Button>
        </div>
      }
    >
      <form
        id="admin-add-owner"
        className="flex flex-col gap-4"
        onSubmit={ownerForm.handleSubmit(({ name: _name, ...data }) =>
          business &&
          createUser.mutate({ ...data, role: "OWNER", businessId: business.id }, { onSuccess: () => { onClose(); ownerForm.reset(); } }),
        )}
      >
        <OwnerFields register={ownerForm.register} />
      </form>
    </Modal>
  );
}

export function ActivityModal({ businessId, businessName, onClose }: { businessId: string | null; businessName: string; onClose: () => void }) {
  const { data, isLoading } = useBusinessActivity(businessId);
  const deleteActivity = useDeleteBusinessActivity();
  const [selected, setSelected] = useState<string[]>([]);
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  // Ignore ticks for entries that have since been deleted
  const chosen = selected.filter((id) => items.some((i) => i.id === id));

  const close = () => {
    setSelected([]);
    onClose();
  };

  const toggle = (id: string) => setSelected((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));

  const deleteSelected = () => {
    if (!businessId || !chosen.length) return;
    deleteActivity.mutate({ businessId, ids: chosen }, { onSuccess: () => setSelected([]) });
  };

  const deleteAll = () => {
    if (!businessId) return;
    confirmAction({
      title: `Delete all activity for ${businessName}?`,
      body: `All ${total} ${total === 1 ? "entry" : "entries"} will be removed. This can't be undone.`,
      confirmLabel: "Delete all",
    }).then((ok) => ok && deleteActivity.mutate({ businessId }, { onSuccess: () => setSelected([]) }));
  };

  return (
    <Modal open={!!businessId} onClose={close} title={`Activity · ${businessName}`} className="max-w-[640px]">
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : !items.length ? (
        <p className="text-sm text-gray-500">No activity recorded for this business.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-[13px] text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 accent-iris"
                checked={chosen.length === items.length}
                onChange={(e) => setSelected(e.target.checked ? items.map((i) => i.id) : [])}
              />
              Select all shown
            </label>
            <p className="text-[12px] text-gray-500">
              {total > items.length ? `Showing the newest ${items.length} of ${total}` : `${total} ${total === 1 ? "entry" : "entries"}`}
            </p>
          </div>
          <div className="max-h-[50vh] overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
            {items.map((log) => {
              const { summary, detail } = describeActivity(log);
              return (
                <label key={log.id} className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50">
                  <input
                    type="checkbox"
                    className="h-4 w-4 mt-0.5 accent-iris shrink-0"
                    checked={chosen.includes(log.id)}
                    onChange={() => toggle(log.id)}
                  />
                  <div className="min-w-0">
                    <p className="text-[13px] text-gray-700">
                      <span className="font-semibold text-gray-900">{log.user.firstName} {log.user.lastName}</span> {summary}
                    </p>
                    {detail && <p className="text-[12px] text-gray-600">{detail}</p>}
                    <p className="text-[12px] text-gray-500">{formatActivityDate(log.createdAt)}, {formatActivityTime(log.createdAt)}</p>
                  </div>
                </label>
              );
            })}
          </div>
          <div className="flex justify-between gap-2.5 flex-wrap border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="danger" type="button" disabled={deleteActivity.isPending} onClick={deleteAll}>
              <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete all
            </Button>
            <div className="flex gap-2.5 ml-auto">
              <Button variant="secondary" type="button" onClick={close}>Close</Button>
              <Button type="button" disabled={!chosen.length} loading={deleteActivity.isPending} onClick={deleteSelected}>
                Delete selected{chosen.length ? ` (${chosen.length})` : ""}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

// Compared the way the name reads on screen, where runs of spaces show as one

// Deleting a business removes everything in it, so the name has to be typed out to confirm
export function DeleteBusinessModal({ business, onClose, onDeleted }: { business: BusinessSummary | null; onClose: () => void; onDeleted?: () => void }) {
  const deleteBusiness = useDeleteBusiness();
  const [typed, setTyped] = useState("");
  const matches = !!business && normaliseName(typed) === normaliseName(business.name);

  const reset = () => {
    setTyped("");
    onClose();
  };

  // Stays open until a deletion under way has finished, so it can't close a different business's dialog later
  const close = () => {
    if (!deleteBusiness.isPending) reset();
  };

  const onDelete = () => {
    if (!business || !matches) return;
    deleteBusiness.mutate({ businessId: business.id, name: typed.trim() }, { onSuccess: () => { reset(); onDeleted?.(); } });
  };

  const people = business?._count.users ?? 0;
  const stores = business?.locations.length ?? 0;

  return (
    <Modal open={!!business} onClose={close} title={`Delete ${business?.name ?? "business"}`}>
      <form onSubmit={(e) => { e.preventDefault(); onDelete(); }} className="flex flex-col gap-4">
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-800">
          <p className="font-semibold">This permanently deletes the business and everything in it.</p>
          <p className="mt-1">
            {people} {people === 1 ? "person" : "people"} and their logins, {stores} {stores === 1 ? "store" : "stores"}, and
            every rota, shift, holiday, swap, notification, category, template and activity entry. It cannot be undone.
          </p>
        </div>
        <Input
          id="confirmBusinessName"
          label={`Type ${business?.name ?? ""} to confirm`}
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
          <Button variant="secondary" type="button" onClick={close} disabled={deleteBusiness.isPending}>Cancel</Button>
          <Button variant="danger" type="submit" disabled={!matches} loading={deleteBusiness.isPending}>
            <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete business
          </Button>
        </div>
      </form>
    </Modal>
  );
}



// A new password for someone, to send to them yourself (Rota has no email)
// Enough of a person for the dialogs: works for the people list and the admin's own lists alike
export interface PersonBasics {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export function SetPasswordModal({ person, onClose, onDone }: { person: PersonBasics | null; onClose: () => void; onDone?: (person: PersonBasics) => void }) {
  const resetPassword = useResetPassword();
  const form = useForm<{ newPassword: string }>();
  const close = () => {
    form.reset();
    onClose();
  };
  return (
    <Modal
      open={!!person}
      onClose={close}
      dirty={form.formState.isDirty}
      title={person ? `New password for ${person.firstName} ${person.lastName}` : "New password"}
      description={person?.email}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
          <Button type="submit" form="admin-password-form" loading={resetPassword.isPending}>Set password</Button>
        </div>
      }
    >
      <form
        id="admin-password-form"
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(({ newPassword }) => {
          if (!person) return;
          resetPassword.mutate({ id: person.id, newPassword }, { onSuccess: () => { onDone?.(person); close(); } });
        })}
      >
        <PasswordField
          id="adminNewPassword"
          label="New password"
          autoComplete="new-password"
          hint="Generate one and copy it, so you can send it to them. They'll use it next time they sign in."
          error={form.formState.errors.newPassword?.message}
          onGenerate={(pw) => form.setValue("newPassword", pw, { shouldValidate: true, shouldDirty: true })}
          {...form.register("newPassword", { required: "Required", minLength: { value: 8, message: "At least 8 characters" } })}
        />
      </form>
    </Modal>
  );
}

// Name and email, e.g. to fix a typo that stops an owner signing in
export function EditPersonModal({ person, onClose }: { person: PersonBasics | null; onClose: () => void }) {
  const qc = useQueryClient();
  const form = useForm<{ firstName: string; lastName: string; email: string }>();
  useEffect(() => {
    if (person) form.reset({ firstName: person.firstName, lastName: person.lastName, email: person.email });
  }, [person, form]);
  const save = useMutation({
    mutationFn: (data: { firstName: string; lastName: string; email: string }) => userApi.updateUser(person!.id, data),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["businesses"] });
      qc.invalidateQueries({ queryKey: ["admin"] });
      toast(`Saved ${u.firstName} ${u.lastName}`, "success");
      onClose();
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't save the changes", "error"),
  });
  const { errors } = form.formState;
  return (
    <Modal
      open={!!person}
      onClose={onClose}
      dirty={form.formState.isDirty}
      title={person ? `Edit ${person.firstName} ${person.lastName}` : "Edit"}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="admin-person-form" loading={save.isPending}>Save</Button>
        </div>
      }
    >
      <form id="admin-person-form" className="flex flex-col gap-4" onSubmit={form.handleSubmit((d) => save.mutate({ ...d, email: d.email.trim() }))}>
        <div className="grid grid-cols-2 gap-3">
          <Input id="editFirstName" label="First name" error={errors.firstName && "Required"} {...form.register("firstName", { required: true })} />
          <Input id="editLastName" label="Last name" error={errors.lastName && "Required"} {...form.register("lastName", { required: true })} />
        </div>
        <Input id="editEmail" label="Email" type="email" error={errors.email && "Required"} {...form.register("email", { required: true })} />
      </form>
    </Modal>
  );
}

export function RenameBusinessModal({ business, onClose }: { business: BusinessSummary | null; onClose: () => void }) {
  const rename = useRenameBusiness();
  const form = useForm<{ name: string }>();
  useEffect(() => {
    if (business) form.reset({ name: business.name });
  }, [business, form]);
  return (
    <Modal
      open={!!business}
      onClose={onClose}
      dirty={form.formState.isDirty}
      title={`Rename ${business?.name || "business"}`}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="admin-rename-form" loading={rename.isPending}>Rename</Button>
        </div>
      }
    >
      <form
        id="admin-rename-form"
        onSubmit={form.handleSubmit(({ name }) => business && rename.mutate({ businessId: business.id, name: name.trim() }, { onSuccess: onClose }))}
      >
        <Input id="renameBusiness" label="Business name" autoComplete="off" error={form.formState.errors.name && "Required"} {...form.register("name", { required: true, validate: (v) => !!v.trim() })} />
      </form>
    </Modal>
  );
}


export type RoleChoice = "OWNER" | "MANAGER" | "EMPLOYEE";

// What the admin can act on: a person from any list
export interface PersonLike extends PersonBasics {
  role: string;
  // Missing means active
  active?: boolean;
  businessId: string | null;
  isAssistantManager?: boolean;
  location?: { id: string; name: string } | null;
}

const ROLE_CHOICES: { value: RoleChoice; label: string; hint: string }[] = [
  { value: "OWNER", label: "Owner", hint: `Runs the whole business: every ${term.store}, person and setting` },
  { value: "MANAGER", label: `${term.Store} manager`, hint: `Runs their own ${term.store}'s rotas, staff and requests` },
  { value: "EMPLOYEE", label: "Employee", hint: "Works shifts, asks for holidays and picks up open shifts" },
];

// Owner, store manager or employee, and which store they belong to
export function ChangeRoleModal({ person, stores, onClose }: { person: PersonLike | null; stores: { id: string; name: string }[]; onClose: () => void }) {
  const setRole = useSetRole();
  const [role, setRoleValue] = useState<RoleChoice>("EMPLOYEE");
  const [store, setStore] = useState("");
  const [assistant, setAssistant] = useState(false);
  useEffect(() => {
    if (!person) return;
    setRoleValue((["OWNER", "MANAGER", "EMPLOYEE"].includes(person.role) ? person.role : "EMPLOYEE") as RoleChoice);
    setStore(person.location?.id ?? "");
    setAssistant(!!person.isAssistantManager);
  }, [person]);
  const dirty = !!person && (role !== person.role || store !== (person.location?.id ?? "") || assistant !== !!person.isAssistantManager);
  const needsStore = role !== "OWNER" && !store;
  const save = () =>
    person &&
    setRole.mutate(
      { id: person.id, role, locationId: store || null, isAssistantManager: role === "EMPLOYEE" && assistant },
      { onSuccess: onClose },
    );
  return (
    <Modal
      open={!!person}
      onClose={onClose}
      dirty={dirty}
      title={person ? `Role for ${person.firstName} ${person.lastName}` : "Role"}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={setRole.isPending} disabled={!dirty || needsStore}>Save</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[13px] font-medium text-fg-2">Role</legend>
          {ROLE_CHOICES.map((c) => (
            <label
              key={c.value}
              className={`flex cursor-pointer items-start gap-3 rounded-control border px-3 py-2.5 ${role === c.value ? "border-iris bg-iris-tint" : "border-line hover:bg-canvas"}`}
            >
              <input type="radio" name="admin-role" className="mt-1" checked={role === c.value} onChange={() => setRoleValue(c.value)} />
              <span>
                <span className="block text-sm font-medium">{c.label}</span>
                <span className="block text-[13px] text-fg-3">{c.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {role === "EMPLOYEE" && (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={assistant} onChange={(e) => setAssistant(e.target.checked)} />
            Assistant manager (can help manage staff, cover and holidays)
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg-2">{role === "OWNER" ? `Home ${term.store} (optional)` : term.Store}</span>
          <select value={store} onChange={(e) => setStore(e.target.value)} className={`${compactFieldClass} h-[38px] cursor-pointer`}>
            <option value="">{role === "OWNER" ? `No home ${term.store}` : `Choose ${term.aStore}`}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      </div>
    </Modal>
  );
}

