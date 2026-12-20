import type { Request } from "express";
import { randomBytes } from "crypto";
import prisma from "../lib/db.js";
import { AppError, ForbiddenError, NotFoundError } from "../lib/errors.js";

// Profile pictures. The browser crops and shrinks them to a small square first, so they stay tiny.
export const MAX_PHOTO_BYTES = 300 * 1024;

// What the bytes really are, from their first few bytes (never trust the name or the browser)
function sniff(data: Buffer) {
  if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data.length > 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

// Who has a picture: everyone in your business (a system admin sees everyone's)
export async function list(req: Request) {
  const where = req.user!.role === "SYSTEM_ADMIN" ? {} : { user: { businessId: req.user!.businessId ?? "-" } };
  return prisma.userPhoto.findMany({ where, select: { userId: true, key: true } });
}

// The picture itself, by its secret key
export async function get(key: string) {
  const photo = await prisma.userPhoto.findUnique({ where: { key }, select: { data: true, contentType: true } });
  if (!photo) throw new NotFoundError("Photo");
  return photo;
}

// Your own picture, sent as a data URL ("data:image/jpeg;base64,...")
export async function setMine(userId: string, image: string) {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(image);
  if (!match) throw new AppError(400, "That isn't a picture we can use. Try a JPEG or PNG.");
  const data = Buffer.from(match[2], "base64");
  if (data.length > MAX_PHOTO_BYTES) throw new AppError(400, "That picture is too big. Try a smaller one.");
  const contentType = sniff(data);
  if (!contentType) throw new AppError(400, "That isn't a picture we can use. Try a JPEG or PNG.");
  const key = randomBytes(18).toString("base64url");
  const saved = await prisma.userPhoto.upsert({
    where: { userId },
    create: { userId, key, data, contentType },
    update: { key, data, contentType },
    select: { userId: true, key: true },
  });
  return saved;
}

export async function removeMine(userId: string) {
  await prisma.userPhoto.deleteMany({ where: { userId } });
  return { removed: true };
}

// An owner (their own business) or a system admin takes down an unsuitable picture; the person is told
export async function removeFor(req: Request, userId: string) {
  const person = await prisma.user.findUnique({ where: { id: userId }, select: { businessId: true } });
  if (!person) throw new NotFoundError("Person");
  if (req.user!.role !== "SYSTEM_ADMIN" && (req.user!.role !== "OWNER" || person.businessId !== req.user!.businessId)) {
    throw new ForbiddenError("Only an owner can remove someone's profile picture");
  }
  const { count } = await prisma.userPhoto.deleteMany({ where: { userId } });
  if (count && userId !== req.user!.userId) {
    await prisma.notification.create({
      data: {
        userId,
        title: "Profile picture removed",
        body: "An owner removed your profile picture. You can add a different one in Settings.",
        data: { type: "PHOTO_REMOVED" },
      },
    });
  }
  return { removed: count > 0 };
}
