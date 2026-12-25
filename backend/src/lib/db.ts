import { PrismaClient } from "@prisma/client";
import { hideBin } from "./bin.js";

const client = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
});

const prisma = hideBin(client);

export default prisma;
