-- Salaries: a pay row is either an hourly rate or a fixed amount a week, month or year
CREATE TYPE "SalaryPeriod" AS ENUM ('WEEK', 'MONTH', 'YEAR');

ALTER TABLE "PayRate" ALTER COLUMN "pencePerHour" DROP NOT NULL,
  ADD COLUMN "salaryPence" INTEGER,
  ADD COLUMN "salaryPeriod" "SalaryPeriod";

-- Exactly one of them
ALTER TABLE "PayRate" ADD CONSTRAINT "PayRate_hourly_or_salary" CHECK (
  ("pencePerHour" IS NOT NULL AND "salaryPence" IS NULL AND "salaryPeriod" IS NULL)
  OR ("pencePerHour" IS NULL AND "salaryPence" IS NOT NULL AND "salaryPeriod" IS NOT NULL)
);
