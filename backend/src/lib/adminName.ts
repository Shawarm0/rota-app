import type { Request } from "express";
import prisma from "./db.js";

// Who's doing this, for things that say who did them
export async function adminName(req: Request) {
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { firstName: true, lastName: true } });
  return user ? `${user.firstName} ${user.lastName}` : "An admin";
}
