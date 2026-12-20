import { Request, RequestHandler } from "express";
import * as dashboardService from "../services/dashboard.service.js";
import * as reportService from "../services/report.service.js";
import { findStore } from "../services/location.service.js";
import { AppError } from "../lib/errors.js";
import { renderHoursReportPdf } from "../services/reportPdf.service.js";
import { getVisibleStores } from "../middleware/authorize.js";
import { term } from "../lib/terms.js";

export const getDashboard: RequestHandler = async (req, res, next) => {
  try {
    // Counted for the stores a tab shows (?storeId=), or every store the user can see
    const data = await dashboardService.getDashboardData(req.user!.businessId!, await storesToReport(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
};

export const getShiftsToCover: RequestHandler = async (req, res, next) => {
  try {
    const data = await dashboardService.getShiftsToCover(req.user!.businessId!, await getVisibleStores(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
};

export const getStaffing: RequestHandler = async (req, res, next) => {
  try {
    const weekStart = req.query.weekStart as string;
    const data = await dashboardService.getStaffingOverview(req.user!.businessId!, weekStart, await getVisibleStores(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
};

const MAX_REPORT_DAYS = 366;

// Validated ?from=YYYY-MM-DD&to=YYYY-MM-DD for reports
function reportRange(req: Request) {
  const from = String(req.query.from ?? "");
  const to = String(req.query.to ?? "");
  const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(d).getTime());
  if (!isDate(from) || !isDate(to)) throw new AppError(400, "Choose a valid start and end date");
  if (from > to) throw new AppError(400, "The start date must be on or before the end date");
  // Keeps very large reports (and PDFs) from tying up the server
  const days = (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000;
  if (days > MAX_REPORT_DAYS) throw new AppError(400, "Reports can cover up to a year at a time");
  return { from, to };
}

// The stores to report on: the visible stores, narrowed to ?storeId when one is chosen
// storeId: one store's id, or several separated by commas (e.g. every store but those open in
// another tab); left out for every store the user can see
async function storesToReport(req: Request) {
  const visible = await getVisibleStores(req);
  const raw = typeof req.query.storeId === "string" ? req.query.storeId : "";
  const ids = [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))].slice(0, 50);
  if (!ids.length) return visible;
  if (visible) return visible.filter((s) => ids.includes(s.id));
  const found = await Promise.all(ids.map((id) => findStore(req.user!.businessId!, id)));
  return found.filter((s): s is NonNullable<typeof s> => !!s);
}

export const getEmployeeSummaries: RequestHandler = async (req, res, next) => {
  try {
    const weekStart = req.query.weekStart as string | undefined;
    const data = await dashboardService.getEmployeeSummaries(
      req.user!.businessId!,
      weekStart && /^\d{4}-\d{2}-\d{2}$/.test(weekStart) ? weekStart : new Date().toISOString().split("T")[0],
      await storesToReport(req),
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
};

export const getHoursReport: RequestHandler = async (req, res, next) => {
  try {
    const { from, to } = reportRange(req);
    const data = await reportService.getHoursReport(req.user!.businessId!, from, to, await storesToReport(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
};

export const exportCSV: RequestHandler = async (req, res, next) => {
  try {
    const { from, to } = reportRange(req);
    const csv = await reportService.exportCSV(req.user!.businessId!, from, to, await storesToReport(req));
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename=report-${from}-${to}.csv`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
};

export const exportPDF: RequestHandler = async (req, res, next) => {
  try {
    const { from, to } = reportRange(req);
    const stores = await storesToReport(req);
    const [detail, context] = await Promise.all([
      reportService.getHoursReportDetail(req.user!.businessId!, from, to, stores),
      reportService.getReportContext(req.user!.businessId!, req.user!.userId),
    ]);
    const pdf = await renderHoursReportPdf({
      ...context,
      ...detail,
      from,
      to,
      storesLabel: stores ? stores.map((s) => s.name).join(", ") || `No ${term.stores}` : `All ${term.stores}`,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=hours-report-${from}-${to}.pdf`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
};
