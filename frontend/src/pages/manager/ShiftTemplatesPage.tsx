import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { formatHours, shiftHours } from "../../lib/time";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Modal } from "../../components/ui/Modal";
import { Skeleton } from "../../components/ui/Skeleton";
import { TimeField } from "../../components/ui/TimeField";
import { confirmAction } from "../../lib/confirm";
import { StorePicker } from "../../components/layout/StorePicker";
import { useStoreView } from "../../hooks/useStoreView";
import { EmptyState } from "../../components/ui/EmptyState";
import { useShiftTemplates, useCreateShiftTemplate, useUpdateShiftTemplate, useDeleteShiftTemplate } from "../../hooks/useShiftTemplates";
import { useLocations } from "../../hooks/useLocations";
import { usePermissions } from "../../hooks/usePermissions";
import { MapPin, Pencil, Plus, Trash2, LayoutTemplate } from "lucide-react";
import type { ShiftTemplate } from "../../types";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneTemplates } from "../../phone/Templates";

interface TemplateForm {
  name: string;
  startTime: string;
  endTime: string;
  locationId: string;
  notes: string;
}

export function ShiftTemplatesPage() {
  const isDesktop = useIsDesktop();
  const { data: allTemplates, isLoading } = useShiftTemplates();
  // The sidebar's store, plus templates for every store
  const { inScope } = useStoreView("templates");
  const templates = allTemplates?.filter((t) => inScope(t.locationId));
  const { data: locations } = useLocations();
  const { isOwner, canEditStoreId, storeOptions } = usePermissions();
  const createTemplate = useCreateShiftTemplate();
  const updateTemplate = useUpdateShiftTemplate();
  const deleteTemplate = useDeleteShiftTemplate();
  // null = closed, "new" = creating, otherwise the template being edited
  const [editing, setEditing] = useState<ShiftTemplate | "new" | null>(null);
  const form = useForm<TemplateForm>();

  // All-store templates are the owner's; store managers manage templates for stores they can edit
  // Templates for every store aren't changed from a tab that works on one store
  const canManage = (t: ShiftTemplate) => (t.locationId ? canEditStoreId(t.locationId) : isOwner && canEditStoreId(null));
  const storeSelectOptions = storeOptions(locations, "id").map((o) => (o.value ? o : { ...o, label: `All ${term.stores}` }));

  // From search: /manager/shift-templates?edit=<id>
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const id = params.get("edit");
    if (!id || !allTemplates) return;
    const t = allTemplates.find((x) => x.id === id);
    if (t) open(t);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, allTemplates]);

  const open = (template: ShiftTemplate | "new") => {
    setEditing(template);
    form.reset(
      template === "new"
        ? { name: "", startTime: "", endTime: "", locationId: storeSelectOptions[0]?.value ?? "", notes: "" }
        : {
            name: template.name,
            startTime: template.startTime,
            endTime: template.endTime,
            locationId: template.locationId ?? "",
            notes: template.notes ?? "",
          },
    );
  };

  const onSubmit = (data: TemplateForm) => {
    const input = { ...data, locationId: data.locationId || null, notes: data.notes || null };
    const done = { onSuccess: () => setEditing(null) };
    if (editing === "new") createTemplate.mutate(input, done);
    else if (editing) updateTemplate.mutate({ id: editing.id, data: input }, done);
  };

  const remove = async (t: ShiftTemplate) => {
    const ok = await confirmAction({
      title: `Delete “${t.name}”?`,
      body: "Shifts already made from it stay as they are.",
      confirmLabel: "Delete template",
    });
    if (ok) deleteTemplate.mutate(t.id);
    return ok;
  };

  return (
    <>
      {/* Phones: a list to tap and swipe (src/phone), with the same form as below */}
      {!isDesktop ? (
        <PhoneTemplates templates={templates} loading={isLoading} canManage={canManage} onOpen={open} onDelete={remove} />
      ) : (
      <>
      <TopBar
        title="Shift templates"
        subtitle="Presets that fill in a shift's times in one tap"
        actions={
          <>
            <StorePicker screen="templates" />
            <Button onClick={() => open("new")}>
              <Plus className="h-4 w-4" /> New template
            </Button>
          </>
        }
      />
      <div className="max-w-[1000px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[124px] rounded-card" />
            ))}
          </div>
        ) : !templates?.length ? (
          <Card>
            <EmptyState
              icon={LayoutTemplate}
              title="No shift templates"
              description="Create templates like “Morning 09:00–17:00” to fill in shifts in one tap."
              action={<Button onClick={() => open("new")}><Plus className="h-4 w-4" /> New template</Button>}
            />
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((t) => (
              <div key={t.id} className="flex flex-col rounded-card border border-line bg-white p-4 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-semibold">{t.name}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[13px] text-fg-3">
                      <MapPin className="h-3 w-3" />
                      {t.location?.name ?? `All ${term.stores}`}
                    </div>
                  </div>
                  {canManage(t) && (
                    <div className="-mr-1.5 -mt-1 flex">
                      <Button variant="ghost" size="sm" className="h-8 w-8 px-0" onClick={() => open(t)} aria-label={`Edit ${t.name}`} title="Edit template">
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 px-0 hover:bg-bad-soft hover:text-bad"
                        aria-label={`Delete ${t.name}`}
                        title="Delete template"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: `Delete “${t.name}”?`,
                            body: "Shifts already made from it stay as they are.",
                            confirmLabel: "Delete template",
                          });
                          if (ok) deleteTemplate.mutate(t.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
                <div className="tnum mt-3 flex items-baseline justify-between rounded-[10px] bg-iris-soft px-3 py-2 text-iris-ink">
                  <span className="text-[15px] font-semibold">{t.startTime} – {t.endTime}</span>
                  <span className="text-[13px]">{formatHours(shiftHours(t.startTime, t.endTime))}</span>
                </div>
                {t.notes && <p className="mt-2 text-[13px] text-fg-2">{t.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
      </>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        dirty={form.formState.isDirty}
        title={editing === "new" ? "New template" : "Edit template"}
        footer={
          <>
          {/* Phones delete from here too, as a swipe isn't the only way to do it */}
          {!isDesktop && editing && editing !== "new" && (
            <Button variant="danger-ghost" type="button" className="px-2" onClick={async () => (await remove(editing)) && setEditing(null)}>
              Delete
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" form="template-form" loading={createTemplate.isPending || updateTemplate.isPending}>
              {editing === "new" ? "Create template" : "Save changes"}
            </Button>
          </div>
          </>
        }
      >
        <form id="template-form" onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <Input id="templateName" label="Name" placeholder="e.g. Morning" {...form.register("name", { required: true })} />
          <div className="grid grid-cols-2 gap-3">
            <Controller
              control={form.control}
              name="startTime"
              rules={{ required: "Required" }}
              render={({ field, fieldState }) => <TimeField id="templateStart" label="Start" value={field.value} onChange={field.onChange} error={fieldState.error?.message} />}
            />
            <Controller
              control={form.control}
              name="endTime"
              rules={{ required: "Required" }}
              render={({ field, fieldState }) => <TimeField id="templateEnd" label="End" value={field.value} onChange={field.onChange} error={fieldState.error?.message} />}
            />
          </div>
          <Select id="templateStore" label={term.Store} options={storeSelectOptions} {...form.register("locationId")} />
          <Input id="templateNotes" label="Notes (optional)" {...form.register("notes")} />
        </form>
      </Modal>
    </>
  );
}
