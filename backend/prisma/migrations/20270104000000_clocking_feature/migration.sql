-- Clocking in is now an extra of its own, on top of timesheets. Everyone with timesheets could already
-- clock in, so they keep it.
UPDATE "Business" SET "features" = array_append("features", 'CLOCKING') WHERE 'TIMESHEETS' = ANY("features") AND NOT 'CLOCKING' = ANY("features");
UPDATE "Business" SET "extraFeatures" = array_append("extraFeatures", 'CLOCKING') WHERE 'TIMESHEETS' = ANY("extraFeatures") AND NOT 'CLOCKING' = ANY("extraFeatures");
UPDATE "Plan" SET "features" = array_append("features", 'CLOCKING') WHERE 'TIMESHEETS' = ANY("features") AND NOT 'CLOCKING' = ANY("features");
