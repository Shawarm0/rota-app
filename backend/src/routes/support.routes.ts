import { Router } from "express";
import { env } from "../config/env.js";

// Where "Report a problem" sends reports: the Tickets site and Rota's key there. The key only lets
// someone create reports (like any browser key), so it's fine for the app to have it.
const router = Router();

router.get("/", (_req, res) => {
  if (!env.TICKETS_URL || !env.TICKETS_KEY) return res.json({ enabled: false });
  res.json({
    enabled: true,
    widgetUrl: `${env.TICKETS_URL.replace(/\/$/, "")}/widget.js`,
    key: env.TICKETS_KEY,
    // Which release they were on, shown on the ticket
    version: env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7),
  });
});

export default router;
