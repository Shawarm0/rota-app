-- The extras a business's plan includes. New businesses start with none unless some are switched on.
ALTER TABLE "Business" ADD COLUMN "features" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Everyone already using Rota keeps everything they have
UPDATE "Business" SET "features" = ARRAY['ROLES', 'TIMESHEETS', 'WAGES', 'AVAILABILITY', 'REPORTS', 'MULTI_STORE'];
