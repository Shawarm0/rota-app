-- The iPhone app's card to clock in, shortly before a shift: Apple's token for starting one from here,
-- the shifts the phone has a card for already, and the ones sent from here
ALTER TABLE "AppDevice" ADD COLUMN "cardToken" TEXT,
ADD COLUMN "cardsPlanned" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "cardsSent" TEXT[] DEFAULT ARRAY[]::TEXT[];
