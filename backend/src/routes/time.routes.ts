import { Router, type RequestHandler } from "express";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { requireFeature } from "../middleware/requireFeature.js";
import { validate } from "../middleware/validate.js";
import { auditLog } from "../middleware/auditLog.js";
import { AppError } from "../lib/errors.js";
import { addDays, isDate, londonParts } from "../lib/clock.js";
import * as availability from "../services/availability.service.js";
import * as pay from "../services/pay.service.js";
import * as time from "../services/time.service.js";
import {
  approveSchema,
  budgetSchema,
  clockAreaSchema,
  clockInSchema,
  dateAvailabilitySchema,
  entrySchema,
  estimateSchema,
  leaveEarlySchema,
  newEntrySchema,
  payRateSchema,
  weeklyAvailabilitySchema,
} from "../validation/time.schema.js";

// Availability, pay and clocking: what people can work, what it costs, and what they actually worked

const handle =
  (fn: (...args: Parameters<RequestHandler>) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

// ?from=YYYY-MM-DD&to=YYYY-MM-DD, at most about three months
function range(q: Record<string, unknown>) {
  const from = q.from;
  const to = q.to;
  if (!isDate(from) || !isDate(to) || to < from) throw new AppError(400, "Choose a start and end date");
  if (addDays(from, 100) < to) throw new AppError(400, "Choose 100 days or fewer");
  return { from, to };
}
const storeList = (v: unknown) => (typeof v === "string" && v ? v.split(",").filter(Boolean) : undefined);

// ---------- Availability
export const availabilityRoutes = Router();
availabilityRoutes.use(authenticate, requireFeature("AVAILABILITY"));
availabilityRoutes.get("/mine", handle(async (req, res) => res.json(await availability.mine(req.user!.userId))));
availabilityRoutes.put(
  "/mine/weekly",
  validate(weeklyAvailabilitySchema),
  auditLog("UPDATE", "Availability"),
  handle(async (req, res) => res.json(await availability.saveWeekly(req.user!.userId, req.body.days))),
);
availabilityRoutes.post(
  "/mine/dates",
  validate(dateAvailabilitySchema),
  auditLog("CREATE", "Availability"),
  handle(async (req, res) => res.status(201).json(await availability.addDate(req.user!.userId, req.body))),
);
availabilityRoutes.delete(
  "/mine/dates/:id",
  auditLog("DELETE", "Availability"),
  handle(async (req, res) => {
    await availability.removeDate(req.user!.userId, String(req.params.id));
    res.status(204).end();
  }),
);
// Everyone's, for building rotas
availabilityRoutes.get(
  "/",
  authorize("MANAGER", "ASSISTANT_MANAGER"),
  handle(async (req, res) => {
    const { from, to } = range(req.query);
    res.json(await availability.forTeam(req, from, to));
  }),
);

// ---------- Pay
export const payRoutes = Router();
payRoutes.use(authenticate);
// Pay rates are for both the payroll export and the rota's costs
payRoutes.use("/rates", requireFeature("TIMESHEETS", "WAGES"));
payRoutes.use(["/budget", "/estimate"], requireFeature("WAGES"));
payRoutes.use("/clock-area", requireFeature("CLOCKING"));
// Rates are for owners only
payRoutes.get("/rates", authorize("OWNER"), handle(async (req, res) => res.json(await pay.listRates(req))));
payRoutes.put(
  "/rates/:userId",
  authorize("OWNER"),
  validate(payRateSchema),
  auditLog("SET_PAY_RATE", "User"),
  handle(async (req, res) => res.json(await pay.setRate(req, String(req.params.userId), req.body))),
);
payRoutes.delete(
  "/rates/entry/:id",
  authorize("OWNER"),
  auditLog("DELETE_PAY_RATE", "User"),
  handle(async (req, res) => {
    await pay.deleteRate(req, String(req.params.id));
    res.status(204).end();
  }),
);
payRoutes.put(
  "/budget/:locationId",
  authorize("OWNER"),
  validate(budgetSchema),
  auditLog("SET_BUDGET", "Location"),
  handle(async (req, res) => res.json(await pay.setBudget(req, String(req.params.locationId), req.body.weeklyBudgetPence))),
);
// Where each store is for clocking in (owners)
payRoutes.put(
  "/clock-area/:locationId",
  authorize("OWNER"),
  validate(clockAreaSchema),
  auditLog("SET_CLOCK_AREA", "Location"),
  handle(async (req, res) => res.json(await pay.setClockArea(req, String(req.params.locationId), req.body.area))),
);
// Cost of a set of shifts, in totals only
payRoutes.post(
  "/estimate",
  authorize("MANAGER"),
  validate(estimateSchema),
  handle(async (req, res) => res.json(await pay.estimate(req, req.body.shifts, req.body.storeId))),
);

// ---------- Clocking and timesheets (clocking itself isn't in the activity log: the entries are the record)
export const timeRoutes = Router();
timeRoutes.use(authenticate);
// Without clocking in, a timesheet is the rota's own hours: nothing to clock, add or approve
timeRoutes.use(["/timesheet", "/export"], requireFeature("TIMESHEETS"));
timeRoutes.use(["/me", "/clock-in", "/break", "/clock-out", "/leave-early", "/undo-clock-out", "/mine", "/approve", "/entries"], requireFeature("CLOCKING"));
timeRoutes.get("/me", handle(async (req, res) => res.json(await time.current(req.user!.userId, req.user!.businessId))));
timeRoutes.post(
  "/clock-in",
  validate(clockInSchema),
  handle(async (req, res) => res.status(201).json(await time.clockIn(req.user!.userId, req.user!.businessId, req.body.shiftId, req.body.position))),
);
timeRoutes.post("/break/start", handle(async (req, res) => res.json(await time.startBreak(req.user!.userId))));
timeRoutes.post("/break/end", handle(async (req, res) => res.json(await time.endBreak(req.user!.userId))));
timeRoutes.post("/clock-out", handle(async (req, res) => res.json(await time.clockOut(req.user!.userId))));
// Clock out part-way through a shift and tell the managers, so they can find cover
timeRoutes.post(
  "/leave-early",
  validate(leaveEarlySchema),
  auditLog("LEAVE_EARLY", "TimeEntry"),
  handle(async (req, res) => res.json(await time.leaveEarly(req.user!.userId, req.body.reason))),
);
timeRoutes.post(
  "/undo-clock-out",
  validate(clockInSchema),
  auditLog("UNDO_CLOCK_OUT", "TimeEntry"),
  handle(async (req, res) => res.json(await time.undoClockOut(req.user!.userId, req.body.position))),
);
timeRoutes.get(
  "/mine",
  handle(async (req, res) => {
    const today = londonParts(new Date()).date;
    const { from, to } = req.query.from ? range(req.query) : { from: addDays(today, -27), to: today };
    res.json(await time.mine(req.user!.userId, from, to));
  }),
);

timeRoutes.get(
  "/timesheet",
  authorize("MANAGER"),
  handle(async (req, res) => {
    const { from, to } = range(req.query);
    res.json(await time.timesheet(req, from, to, storeList(req.query.stores)));
  }),
);
timeRoutes.post(
  "/approve",
  authorize("MANAGER"),
  validate(approveSchema),
  auditLog("APPROVE", "TimeEntry"),
  handle(async (req, res) => res.json(await time.approve(req, req.body.ids))),
);
timeRoutes.post(
  "/entries",
  authorize("MANAGER"),
  validate(newEntrySchema),
  auditLog("CREATE", "TimeEntry"),
  handle(async (req, res) => res.status(201).json(await time.createEntry(req, req.body))),
);
timeRoutes.patch(
  "/entries/:id",
  authorize("MANAGER"),
  validate(entrySchema),
  auditLog("UPDATE", "TimeEntry"),
  handle(async (req, res) => res.json(await time.updateEntry(req, String(req.params.id), req.body))),
);
timeRoutes.delete(
  "/entries/:id",
  authorize("MANAGER"),
  auditLog("DELETE", "TimeEntry"),
  handle(async (req, res) => {
    await time.removeEntry(req, String(req.params.id));
    res.status(204).end();
  }),
);
// Hours for payroll (approved ones, or the rota's without clocking in), as a CSV (default) or a PDF (?file=pdf)
timeRoutes.get(
  "/export",
  authorize("MANAGER"),
  auditLog("EXPORT", "TimeEntry"),
  handle(async (req, res) => {
    const { from, to } = range(req.query);
    const format = req.query.format === "detail" ? "detail" : "summary";
    // One person's hours only
    const person = typeof req.query.person === "string" && req.query.person ? req.query.person : undefined;
    // A printable PDF, laid out like the hours report
    if (req.query.file === "pdf") {
      const { pdf, waiting, filename } = await time.exportPdf(req, from, to, storeList(req.query.stores), format, person);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("X-Waiting-Approval", String(waiting));
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, X-Waiting-Approval");
      res.send(pdf);
      return;
    }
    const { csv, waiting, filename } = await time.exportCsv(req, from, to, storeList(req.query.stores), format, person);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("X-Waiting-Approval", String(waiting));
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, X-Waiting-Approval");
    // A byte-order mark so Excel reads £ and accents correctly
    res.send("\uFEFF" + csv);
  }),
);
