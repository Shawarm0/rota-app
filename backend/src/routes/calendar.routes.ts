import { Router } from "express";
import * as calendarController from "../controllers/calendar.controller.js";

const router = Router();

// Public: calendar apps can't sign in, so the secret in the link is the key
router.get("/:token.ics", calendarController.feed);

export default router;
