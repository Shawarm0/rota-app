-- "Sign out of every device": tokens issued before this time are refused
ALTER TABLE "User" ADD COLUMN "signedOutAt" TIMESTAMP(3);
