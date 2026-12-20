-- What a business calls its places of work (store, site, branch...); null means "store"
ALTER TABLE "Business" ADD COLUMN "placeWord" TEXT, ADD COLUMN "placeWordPlural" TEXT;
