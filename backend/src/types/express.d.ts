import { Role } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        role: Role;
        businessId: string | null;
        // Set when a system admin is signed in as this person ("Sign in as")
        impersonatorId?: string;
      };
    }
  }
}
