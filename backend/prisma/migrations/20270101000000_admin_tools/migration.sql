-- The system admin can pause a business (no one in it can sign in until it's resumed) and keep notes on it
ALTER TABLE "Business" ADD COLUMN "pausedAt" TIMESTAMP(3),
ADD COLUMN "adminNotes" TEXT;

-- One row for each day someone used Rota, for the admin's statistics
CREATE TABLE "DailyUse" (
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,

    CONSTRAINT "DailyUse_pkey" PRIMARY KEY ("userId","date")
);

CREATE INDEX "DailyUse_date_idx" ON "DailyUse"("date");

ALTER TABLE "DailyUse" ADD CONSTRAINT "DailyUse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Before today, the days we can tell from what's kept: things they did (not an admin signed in as them),
-- when they signed in and last used it, and clocking in
INSERT INTO "DailyUse" ("userId", "date")
SELECT DISTINCT used."userId", used."at"::date
FROM (
    SELECT "userId", "createdAt" AS "at" FROM "AuditLog" WHERE NOT (COALESCE("details", '{}'::jsonb) ? 'impersonatedBy')
    UNION ALL
    SELECT "userId", "createdAt" FROM "Session"
    UNION ALL
    SELECT "userId", "expiresAt" - INTERVAL '7 days' FROM "Session"
    UNION ALL
    SELECT "userId", "clockIn" FROM "TimeEntry" WHERE "editedById" IS NULL
) used
JOIN "User" u ON u."id" = used."userId" AND u."role" <> 'SYSTEM_ADMIN'
WHERE used."at" <= CURRENT_TIMESTAMP
ON CONFLICT DO NOTHING;
