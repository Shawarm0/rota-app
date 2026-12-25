-- Plans the system admin sells: what each costs, includes, and how many people it covers
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pricePence" INTEGER NOT NULL DEFAULT 0,
    "yearly" BOOLEAN NOT NULL DEFAULT false,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "maxPeople" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Plan_name_key" ON "Plan"("name");

-- Businesses already here have no plan, and carry on exactly as they are until one is picked
ALTER TABLE "Business" ADD COLUMN "planId" TEXT,
ADD COLUMN "extraFeatures" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "customPricePence" INTEGER,
ADD COLUMN "trialEndsOn" DATE,
ADD COLUMN "closeAfterTrial" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "paidUntil" DATE,
ADD COLUMN "deletedAt" TIMESTAMP(3),
ADD COLUMN "deletedBy" TEXT;
ALTER TABLE "Business" ADD CONSTRAINT "Business_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Business_planId_idx" ON "Business"("planId");

-- Payments marked by hand. They outlive their business, so past income stays right.
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "businessName" TEXT NOT NULL,
    "amountPence" INTEGER NOT NULL,
    "paidOn" DATE NOT NULL,
    "paidUntil" DATE NOT NULL,
    "previousPaidUntil" DATE,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Payment_businessId_idx" ON "Payment"("businessId");
CREATE INDEX "Payment_paidOn_idx" ON "Payment"("paidOn");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The bin, and two-step sign-in
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3),
ADD COLUMN "binInfo" JSONB,
ADD COLUMN "twoStepSecret" TEXT,
ADD COLUMN "twoStepOnAt" TIMESTAMP(3),
ADD COLUMN "twoStepLastUsed" INTEGER,
ADD COLUMN "recoveryCodes" TEXT[] DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "User_deletedAt_idx" ON "User"("deletedAt");

-- Every try at signing in, whether it worked or not. Kept for 90 days.
CREATE TABLE "SignIn" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "userId" TEXT,
    "result" TEXT NOT NULL,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignIn_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SignIn_userId_createdAt_idx" ON "SignIn"("userId", "createdAt");
CREATE INDEX "SignIn_createdAt_idx" ON "SignIn"("createdAt");
ALTER TABLE "SignIn" ADD CONSTRAINT "SignIn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The sign-ins still open are the only past ones we know of
INSERT INTO "SignIn" ("id", "email", "userId", "result", "createdAt")
SELECT s."id", LOWER(u."email"), s."userId", 'OK', s."createdAt" FROM "Session" s JOIN "User" u ON u."id" = s."userId";

-- Messages across the top of the app
CREATE TABLE "Banner" (
    "id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "tone" TEXT NOT NULL DEFAULT 'info',
    "businessId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- When Rota is closed to everyone but admins. One row, or none.
CREATE TABLE "Closure" (
    "id" TEXT NOT NULL DEFAULT 'rota',
    "message" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),

    CONSTRAINT "Closure_pkey" PRIMARY KEY ("id")
);
