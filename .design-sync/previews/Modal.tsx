import { Modal, Button, Input } from "frontend";

export const EditShift = () => (
  <Modal open onClose={() => {}} title="Edit shift" description="Sam Okafor, Tuesday 3 December">
    <div className="flex flex-col gap-4">
      <Input id="startTime" label="Start time" type="time" defaultValue="09:00" />
      <Input id="endTime" label="End time" type="time" defaultValue="17:30" />
      <div className="flex justify-between gap-2.5 pt-2">
        <Button variant="danger-ghost">Delete shift</Button>
        <div className="flex gap-2.5">
          <Button variant="secondary">Cancel</Button>
          <Button>Save</Button>
        </div>
      </div>
    </div>
  </Modal>
);

export const Panel = () => (
  <Modal open onClose={() => {}} variant="panel" title="Add shift" description="Kingsway, Friday 6 December">
    <div className="flex flex-col gap-4">
      <Input id="panelStart" label="Start time" type="time" defaultValue="17:00" />
      <Input id="panelEnd" label="End time" type="time" defaultValue="22:00" />
      <div className="flex justify-end gap-2.5 pt-2">
        <Button variant="secondary">Cancel</Button>
        <Button>Add shift</Button>
      </div>
    </div>
  </Modal>
);
