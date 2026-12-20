-- Staff who work across every site rather than belonging to one
ALTER TABLE "Business" ADD COLUMN "sharedStaff" BOOLEAN NOT NULL DEFAULT false;
