import { RequestHandler } from "express";
import * as calendarService from "../services/calendar.service.js";
import { NotFoundError } from "../lib/errors.js";
import { param } from "../lib/params.js";

export const feed: RequestHandler = async (req, res, next) => {
  try {
    const ics = await calendarService.buildFeed(param(req, "token"));
    if (ics === null) throw new NotFoundError("Calendar");
    res.set({
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="shifts.ics"',
      "Cache-Control": "private, no-cache",
    });
    res.send(ics);
  } catch (err) {
    next(err);
  }
};
