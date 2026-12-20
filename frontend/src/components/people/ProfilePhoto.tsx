import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Camera } from "lucide-react";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { toast } from "../ui/Toast";
import { usePhotoMap, useRemoveMyPhoto, useSetMyPhoto } from "../../hooks/usePhotos";
import type { User } from "../../types";

// What's saved: a square this many pixels across, as a JPEG
const OUT = 320;
// The framing circle on screen
const VIEW = 240;

// Your profile picture on Settings: add, change (zoom and drag to frame it) or remove
export function ProfilePhoto({ user }: { user: User }) {
  const has = usePhotoMap().has(user.id);
  const remove = useRemoveMyPhoto();
  const input = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Choose a picture (JPEG, PNG or HEIC from your phone)", "error");
    try {
      setImage(await createImageBitmap(file));
    } catch {
      toast("Couldn't open that picture. Try a JPEG or PNG.", "error");
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={() => input.current?.click()} className="group relative rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris" aria-label={has ? "Change your profile picture" : "Add a profile picture"}>
        <Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} size="lg" self className="!h-16 !w-16 !text-lg" />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-ink text-white transition-transform group-hover:scale-110">
          <Camera className="h-3 w-3" />
        </span>
      </button>
      {has && (
        <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className="text-[12px] font-medium text-fg-3 hover:text-bad disabled:opacity-50">
          Remove
        </button>
      )}
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.target.files?.[0])} />
      {image && <FramePhoto image={image} onClose={() => setImage(null)} onChooseAnother={() => input.current?.click()} />}
    </div>
  );
}

// Zoom and drag the picture inside a circle, then save a small square of what's in it
function FramePhoto({ image, onClose, onChooseAnother }: { image: ImageBitmap; onClose: () => void; onChooseAnother: () => void }) {
  const save = useSetMyPhoto();
  const canvas = useRef<HTMLCanvasElement>(null);
  // Smallest scale that still fills the circle
  const cover = Math.max(VIEW / image.width, VIEW / image.height);
  const [zoom, setZoom] = useState(1);
  // Centre of the circle, in the picture's own pixels
  const [centre, setCentre] = useState({ x: image.width / 2, y: image.height / 2 });
  const drag = useRef<{ x: number; y: number; centre: { x: number; y: number } } | null>(null);
  const scale = cover * zoom;

  // Keep the circle inside the picture
  const clamp = (c: { x: number; y: number }, s = scale) => {
    const half = VIEW / 2 / s;
    return { x: Math.min(Math.max(c.x, half), image.width - half), y: Math.min(Math.max(c.y, half), image.height - half) };
  };

  const draw = (target: HTMLCanvasElement, size: number) => {
    const ctx = target.getContext("2d")!;
    const s = (scale * size) / VIEW;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(image, size / 2 - centre.x * s, size / 2 - centre.y * s, image.width * s, image.height * s);
  };

  useEffect(() => {
    if (canvas.current) draw(canvas.current, canvas.current.width);
  });

  const onDown = (e: ReactPointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, centre };
  };
  const onMove = (e: ReactPointerEvent) => {
    if (!drag.current) return;
    setCentre(clamp({ x: drag.current.centre.x - (e.clientX - drag.current.x) / scale, y: drag.current.centre.y - (e.clientY - drag.current.y) / scale }));
  };
  const onZoom = (z: number) => {
    setZoom(z);
    setCentre((c) => clamp(c, cover * z));
  };

  const use = () => {
    const out = document.createElement("canvas");
    out.width = out.height = OUT;
    draw(out, OUT);
    save.mutate(out.toDataURL("image/jpeg", 0.86), { onSuccess: onClose });
  };

  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  return (
    <Modal
      open
      onClose={onClose}
      title="Your profile picture"
      description="Everyone in your business can see it. Drag to move it, and use the slider to zoom."
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button variant="ghost" type="button" onClick={onChooseAnother}>
            Choose another
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" onClick={use} loading={save.isPending}>
              Save picture
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 py-2">
        <div className="relative touch-none select-none" style={{ width: VIEW, height: VIEW }}>
          <canvas
            ref={canvas}
            width={VIEW * dpr}
            height={VIEW * dpr}
            style={{ width: VIEW, height: VIEW }}
            className="cursor-grab rounded-full bg-canvas shadow-[0_0_0_1px_rgba(16,24,40,0.08)] active:cursor-grabbing"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onWheel={(e) => onZoom(Math.min(4, Math.max(1, zoom - e.deltaY / 500)))}
            aria-label="Picture preview: drag to move it"
          />
        </div>
        <label className="flex w-full max-w-[240px] items-center gap-3 text-[13px] text-fg-3">
          <span aria-hidden="true">−</span>
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => onZoom(Number(e.target.value))} aria-label="Zoom" className="flex-1 accent-[var(--color-iris)]" />
          <span aria-hidden="true">+</span>
        </label>
      </div>
    </Modal>
  );
}
