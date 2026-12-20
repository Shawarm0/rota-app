-- Each person's own sidebar order and hidden pages
ALTER TABLE "User" ADD COLUMN "navLayout" JSONB;
