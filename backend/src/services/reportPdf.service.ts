import { COLOURS, createPdf, drawCards, drawHeader, drawTable, finishPdf, hours, sectionTitle } from "../lib/pdf.js";
import { term } from "../lib/terms.js";

interface ReportTotals {
  totalShifts: number;
  rotaHours: number;
  extraHours: number;
  totalHours: number;
}

interface PdfReport {
  businessName: string;
  storesLabel: string;
  generatedBy: string;
  from: string;
  to: string;
  rows: (ReportTotals & { name: string; store: string | null; stores: { store: string; hours: number }[] })[];
  byStore: (ReportTotals & { store: string })[];
  // Worked out from exact minutes, so they match every table's figures
  totals: ReportTotals;
}

// A printable hours report for a date range: header, summary figures, hours by store and a staff table
export function renderHoursReportPdf(report: PdfReport): Promise<Buffer> {
  const { doc, done, pageWidth } = createPdf(`Hours report ${report.from} to ${report.to}`);

  drawHeader(doc, { title: "Hours Report", businessName: report.businessName, from: report.from, to: report.to, storesLabel: report.storesLabel, generatedBy: report.generatedBy });

  // Summary figures
  const staffWorked = report.rows.filter((r) => r.totalShifts > 0).length;
  drawCards(doc, pageWidth, [
    { label: "Total hours", value: hours(report.totals.totalHours) },
    { label: "Rota hours", value: hours(report.totals.rotaHours) },
    { label: "Extra hours", value: hours(report.totals.extraHours), colour: COLOURS.extra },
    { label: "Shifts", value: String(report.totals.totalShifts) },
    { label: "Staff worked", value: String(staffWorked) },
  ]);

  // Extra hours stand out in amber
  const extraColour = (col: { label: string }, cell: string) => (col.label.startsWith("Extra") && cell !== "—" ? COLOURS.extra : undefined);
  const extraCell = (value: number) => (value ? hours(value) : "—");
  const totalCells = [String(report.totals.totalShifts), hours(report.totals.rotaHours), extraCell(report.totals.extraHours), hours(report.totals.totalHours)];

  // Hours by store, when more than one store is involved
  if (report.byStore.length > 1) {
    sectionTitle(doc, `Hours by ${term.store}`, `Counted at the ${term.store} each shift was worked.`);
    drawTable(
      doc,
      pageWidth,
      [
        { label: term.Store, width: pageWidth * 0.36 },
        { label: "Shifts", width: pageWidth * 0.14, align: "right" },
        { label: "Rota hrs", width: pageWidth * 0.16, align: "right" },
        { label: "Extra hrs", width: pageWidth * 0.16, align: "right" },
        { label: "Total hrs", width: pageWidth * 0.18, align: "right" },
      ],
      report.byStore.map((s) => [s.store, String(s.totalShifts), hours(s.rotaHours), extraCell(s.extraHours), hours(s.totalHours)]),
      ["Total", ...totalCells],
      extraColour,
    );
  }

  // Staff
  sectionTitle(doc, "Staff", "Extra hours are claimed, covered and additional shifts.");
  if (report.rows.length === 0) {
    doc.font("Body").fontSize(10).fillColor(COLOURS.muted).text("No staff or shifts in this period.");
  } else {
    drawTable(
      doc,
      pageWidth,
      [
        { label: "Employee", width: pageWidth * 0.27 },
        { label: `Home ${term.store}`, width: pageWidth * 0.19 },
        { label: "Shifts", width: pageWidth * 0.1, align: "right" },
        { label: "Rota hrs", width: pageWidth * 0.14, align: "right" },
        { label: "Extra hrs", width: pageWidth * 0.15, align: "right" },
        { label: "Total hrs", width: pageWidth * 0.15, align: "right" },
      ],
      report.rows.map((r) => [r.name, r.store ?? "—", String(r.totalShifts), hours(r.rotaHours), extraCell(r.extraHours), hours(r.totalHours)]),
      report.rows.length > 1 ? ["Total", "", ...totalCells] : undefined,
      extraColour,
    );
  }

  // Staff who worked at more than one store, with their hours at each
  const splitStaff = report.rows.filter((r) => r.stores.length > 1);
  if (splitStaff.length > 0) {
    sectionTitle(doc, `Staff working at more than one ${term.store}`, `Hours each person worked at each ${term.store}.`);
    drawTable(
      doc,
      pageWidth,
      [
        { label: "Employee", width: pageWidth * 0.34 },
        { label: `Home ${term.store}`, width: pageWidth * 0.22 },
        { label: "Worked at", width: pageWidth * 0.26 },
        { label: "Hours", width: pageWidth * 0.18, align: "right" },
      ],
      splitStaff.flatMap((r) => r.stores.map((s, i) => [i === 0 ? r.name : "", i === 0 ? (r.store ?? "—") : "", s.store, hours(s.hours)])),
    );
  }

  finishPdf(doc, pageWidth, `${report.businessName} · Hours report`);
  return done;
}
