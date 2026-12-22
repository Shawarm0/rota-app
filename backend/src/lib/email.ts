import { z } from "zod";
import prisma from "./db.js";
import { ConflictError } from "./errors.js";

// Emails are saved in lower case with no stray spaces, so "Grace@Shop.com " and "grace@shop.com" are one person
export const emailField = z.string().trim().toLowerCase().email();

// Looks past capitals, as accounts made before emails were tidied may still have them
export async function assertEmailFree(email: string, exceptUserId?: string) {
  const taken = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) },
    select: { id: true },
  });
  if (taken) throw new ConflictError("Someone already uses that email");
}
