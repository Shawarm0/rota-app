import { useState } from "react";
import clsx from "clsx";
import { usePhotoMap } from "../../hooks/usePhotos";

// Soft tints for initials, picked from the name so a person keeps the same colour everywhere
const tints = [
  "bg-iris-tint text-iris-ink",
  "bg-[#ddf3e9] text-ok-ink",
  "bg-[#fce9d9] text-warn-ink",
  "bg-line-soft text-fg-2",
];

function tintFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return tints[h % tints.length];
}

const sizes = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-7 w-7 text-[11px]",
  md: "h-8 w-8 text-xs",
  lg: "h-10 w-10 text-sm",
};

interface AvatarProps {
  // Shows their profile picture, if they have one
  userId?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  size?: keyof typeof sizes;
  className?: string;
  // Solid ink, for the signed-in person
  self?: boolean;
}

export function Avatar({ userId, firstName, lastName, size = "md", className, self }: AvatarProps) {
  const first = firstName || "";
  const last = lastName || "";
  const initials = `${first[0] || ""}${last[0] || ""}`.toUpperCase() || "?";
  const photo = usePhotoMap().get(userId ?? "");
  // A picture that won't load falls back to initials
  const [failed, setFailed] = useState<string | null>(null);
  if (photo && failed !== photo) {
    return (
      <img
        src={photo}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(photo)}
        className={clsx("inline-block flex-shrink-0 rounded-full bg-line-soft object-cover", sizes[size], className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={clsx(
        "inline-flex flex-shrink-0 items-center justify-center rounded-full font-semibold",
        sizes[size],
        self ? "bg-ink text-white" : tintFor(`${first} ${last}`),
        className,
      )}
    >
      {initials}
    </span>
  );
}
