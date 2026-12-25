-- Categories become roles, shared by the whole business. Each store's own copy of the same role
-- ("Kitchen" at two stores) becomes one: the oldest is kept, with its colour, and everyone moves to it.
CREATE TEMP TABLE "_role_merge" AS
SELECT "id",
       FIRST_VALUE("id") OVER (PARTITION BY "businessId", LOWER(TRIM("name")) ORDER BY "createdAt", "id") AS "keep"
FROM "Category";

UPDATE "User" u SET "categoryId" = m."keep" FROM "_role_merge" m WHERE u."categoryId" = m."id" AND m."id" <> m."keep";
DELETE FROM "Category" c USING "_role_merge" m WHERE c."id" = m."id" AND m."id" <> m."keep";
UPDATE "Category" SET "name" = TRIM("name") WHERE "name" <> TRIM("name");
DROP TABLE "_role_merge";

ALTER TABLE "Category" DROP CONSTRAINT IF EXISTS "Category_locationId_fkey";
DROP INDEX IF EXISTS "Category_locationId_name_key";
DROP INDEX IF EXISTS "Category_businessId_idx";
ALTER TABLE "Category" DROP COLUMN "locationId";
CREATE UNIQUE INDEX "Category_businessId_name_key" ON "Category"("businessId", "name");

-- Roles someone can also do, besides their main one
CREATE TABLE "UserAlsoRole" (
    "userId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    CONSTRAINT "UserAlsoRole_pkey" PRIMARY KEY ("userId","categoryId")
);
CREATE INDEX "UserAlsoRole_categoryId_idx" ON "UserAlsoRole"("categoryId");
ALTER TABLE "UserAlsoRole" ADD CONSTRAINT "UserAlsoRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserAlsoRole" ADD CONSTRAINT "UserAlsoRole_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- How many of a role a store wants each day, Monday first. No row means the role is only a colour there.
CREATE TABLE "RoleNeed" (
    "locationId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "days" INTEGER[],
    CONSTRAINT "RoleNeed_pkey" PRIMARY KEY ("locationId","categoryId")
);
CREATE INDEX "RoleNeed_categoryId_idx" ON "RoleNeed"("categoryId");
ALTER TABLE "RoleNeed" ADD CONSTRAINT "RoleNeed_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleNeed" ADD CONSTRAINT "RoleNeed_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A shift's own role, when it isn't just the person's main one
ALTER TABLE "Shift" ADD COLUMN "categoryId" TEXT;
CREATE INDEX "Shift_categoryId_idx" ON "Shift"("categoryId");
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
