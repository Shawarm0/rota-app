-- How many weeks a new rota covers: the business's default, and a store's own if it has one
ALTER TABLE "Business" ADD COLUMN "rotaWeeks" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "Location" ADD COLUMN "rotaWeeks" INTEGER;
