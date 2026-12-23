-- Phones running the Rota iOS app: a hashed key for its widget and reminders, and its Apple push token
CREATE TABLE "AppDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "apnsToken" TEXT,
    "apnsEnv" TEXT,
    "name" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppDevice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AppDevice_keyHash_key" ON "AppDevice"("keyHash");
CREATE UNIQUE INDEX "AppDevice_apnsToken_key" ON "AppDevice"("apnsToken");
CREATE INDEX "AppDevice_userId_idx" ON "AppDevice"("userId");

ALTER TABLE "AppDevice" ADD CONSTRAINT "AppDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
