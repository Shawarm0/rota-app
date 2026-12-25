import logger from "./lib/logger.js";
import { emptyOld } from "./services/bin.service.js";
import { forgetOld } from "./services/signIn.service.js";

// Tidying up, soon after starting and then a few times a day
async function tidy() {
  try {
    const [binned, signIns] = [await emptyOld(), await forgetOld()];
    if (binned || signIns) logger.info({ binned, signIns }, "Tidied up");
  } catch (err) {
    logger.error(err, "Couldn't tidy up");
  }
}

export function startJobs() {
  setTimeout(tidy, 60_000).unref();
  setInterval(tidy, 6 * 3_600_000).unref();
}
