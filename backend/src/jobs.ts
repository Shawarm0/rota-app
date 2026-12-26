import logger from "./lib/logger.js";
import { emptyOld } from "./services/bin.service.js";
import { forgetOldCards, sendDueCards } from "./services/clockInCard.service.js";
import { forgetOld } from "./services/signIn.service.js";

// Tidying up, soon after starting and then a few times a day
async function tidy() {
  try {
    const [binned, signIns] = [await emptyOld(), await forgetOld()];
    await forgetOldCards();
    if (binned || signIns) logger.info({ binned, signIns }, "Tidied up");
  } catch (err) {
    logger.error(err, "Couldn't tidy up");
  }
}

// iPhones' cards to clock in, shortly before shifts start
let sending = false;
async function cards() {
  if (sending) return;
  sending = true;
  try {
    await sendDueCards();
  } catch (err) {
    logger.error(err, "Couldn't send clock-in cards");
  } finally {
    sending = false;
  }
}

export function startJobs() {
  setInterval(cards, 20_000).unref();
  setTimeout(tidy, 60_000).unref();
  setInterval(tidy, 6 * 3_600_000).unref();
}
