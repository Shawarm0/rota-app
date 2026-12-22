import { AlertTriangle } from "lucide-react";
import { Modal } from "./Modal";
import { Button } from "./Button";
import { useConfirmStore } from "../../lib/confirm";

export function ConfirmHost() {
  const request = useConfirmStore((s) => s.request);
  const settle = useConfirmStore((s) => s.settle);
  const danger = request?.tone !== "default";
  return (
    <Modal
      open={!!request}
      onClose={() => settle(false)}
      className="sm:max-w-[420px]"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" type="button" onClick={() => settle(false)}>
            {request?.cancelLabel || "Cancel"}
          </Button>
          <Button variant={danger ? "danger" : "primary"} type="button" autoFocus onClick={() => settle(true)}>
            {request?.confirmLabel || "Confirm"}
          </Button>
        </div>
      }
    >
      <div className="flex gap-3.5">
        {danger && (
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-bad-soft text-bad">
            <AlertTriangle className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="text-[17px] font-semibold leading-6">{request?.title}</h2>
          {request?.body && <div className="mt-1 text-sm text-fg-2">{request.body}</div>}
        </div>
      </div>
    </Modal>
  );
}
