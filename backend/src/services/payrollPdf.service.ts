import { COLOURS, MARGIN, createPdf, drawCards, drawHeader, drawTable, finishPdf, hours, keepTogether, sectionTitle, sizeColumns } from "../lib/pdf.js";

// Approved hours for payroll, laid out like the hours report

export interface PayrollPerson {
  name: string;
  stores: string[];
  shifts: number;
  minutes: number;
  pence: number;
  // Hourly rates used (pence); several when pay changed during the period
  rates: number[];
  noRate: boolean;
}

export interface PayrollShift {
  date: string;
  name: string;
  store: string;
  rota: string;
  clocked: string;
  breakMinutes: number;
  minutes: number;
  pence: number | null;
  // Times changed by a manager, or a clock-out undone
  changed: boolean;
}

export interface PayrollPdf {
  businessName: string;
  storesLabel: string;
  generatedBy: string;
  from: string;
  to: string;
  showPay: boolean;
  people: PayrollPerson[];
  // Every approved shift, when asked for
  shifts: PayrollShift[] | null;
  // Entries in the period not approved yet (left out)
  waiting: number;
}

const money = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rateText = (p: PayrollPerson) => {
  if (!p.rates.length) return "No rate";
  const lo = Math.min(...p.rates);
  const hi = Math.max(...p.rates);
  return lo === hi ? money(lo) : `${money(lo)}–${money(hi)}`;
};
const dayText = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function renderPayrollPdf(r: PayrollPdf): Promise<Buffer> {
  const { doc, done, pageWidth } = createPdf(`Payroll hours ${r.from} to ${r.to}`);
  drawHeader(doc, { title: "Payroll Hours", businessName: r.businessName, from: r.from, to: r.to, storesLabel: r.storesLabel, generatedBy: r.generatedBy });

  const totalMinutes = r.people.reduce((m, p) => m + p.minutes, 0);
  const totalPence = r.people.reduce((m, p) => m + p.pence, 0);
  const totalShifts = r.people.reduce((m, p) => m + p.shifts, 0);
  drawCards(doc, pageWidth, [
    { label: "Paid hours", value: hours(totalMinutes / 60) },
    ...(r.showPay ? [{ label: "Gross pay", value: money(totalPence) }] : []),
    { label: "Staff paid", value: String(r.people.length) },
    { label: "Shifts", value: String(totalShifts) },
    { label: "Not approved", value: String(r.waiting), colour: r.waiting ? COLOURS.bad : undefined },
  ]);

  if (r.waiting) {
    doc.font("Body-Bold").fontSize(9.5).fillColor(COLOURS.bad)
      .text(`${r.waiting} ${r.waiting === 1 ? "entry in this period isn't" : "entries in this period aren't"} approved yet, so ${r.waiting === 1 ? "it isn't" : "they aren't"} included. Approve them on Timesheets and export again.`, MARGIN, doc.y - 12, { width: pageWidth });
    doc.moveDown(1.2);
  }
  const noRate = r.showPay && r.people.some((p) => p.noRate);

  sectionTitle(
    doc,
    r.showPay ? "Pay by person" : "Hours by person",
    `Approved hours only. Paid hours are clocked time less breaks.${noRate ? " Hours with no pay rate aren't in gross pay." : ""}`,
  );
  if (!r.people.length) {
    doc.font("Body").fontSize(10).fillColor(COLOURS.muted).text("No approved hours in this period.");
    doc.moveDown(1);
  } else {
    const rows = r.people.map((p) => [
      p.name,
      p.stores.join(", ") || "—",
      String(p.shifts),
      hours(p.minutes / 60),
      ...(r.showPay ? [rateText(p), p.noRate && !p.pence ? "—" : `${money(p.pence)}${p.noRate ? " *" : ""}`] : []),
    ]);
    const totals = r.people.length > 1 ? ["Total", "", String(totalShifts), hours(totalMinutes / 60), ...(r.showPay ? ["", money(totalPence)] : [])] : undefined;
    const columns = sizeColumns(
      doc,
      pageWidth,
      [
        { label: "Employee", grow: true },
        { label: "Stores", grow: true },
        { label: "Shifts", align: "right" },
        { label: "Paid hrs", align: "right" },
        ...(r.showPay ? [{ label: "Hourly rate", align: "right" as const }, { label: "Gross pay", align: "right" as const }] : []),
      ],
      rows,
      totals,
    );
    drawTable(doc, pageWidth, columns, rows, totals, (col, cell) => (col.label === "Hourly rate" && cell === "No rate" ? COLOURS.bad : undefined));
  }

  if (r.shifts) {
    const changed = r.shifts.some((s) => s.changed);
    sectionTitle(doc, "Every shift", changed ? "* Times changed by a manager, or a clock-out the person undid." : undefined);
    if (!r.shifts.length) {
      doc.font("Body").fontSize(10).fillColor(COLOURS.muted).text("No approved hours in this period.");
      doc.moveDown(1);
    } else {
      const style = { fontSize: 8.5, padding: 6 };
      const rows = r.shifts.map((s) => [
        dayText(s.date),
        s.name,
        s.store || "—",
        s.rota || "Not on rota",
        `${s.clocked}${s.changed ? " *" : ""}`,
        s.breakMinutes ? `${s.breakMinutes}m` : "—",
        hours(s.minutes / 60),
        ...(r.showPay ? [s.pence === null ? "—" : money(s.pence)] : []),
      ]);
      const columns = sizeColumns(
        doc,
        pageWidth,
        [
          { label: "Date" },
          { label: "Employee", grow: true },
          { label: "Store", grow: true },
          { label: "Rota" },
          { label: "Clocked" },
          { label: "Break", align: "right" },
          { label: "Paid hrs", align: "right" },
          ...(r.showPay ? [{ label: "Pay", align: "right" as const }] : []),
        ],
        rows,
        undefined,
        style,
      );
      drawTable(doc, pageWidth, columns, rows, undefined, (col, cell) => (col.label === "Rota" && cell === "Not on rota" ? COLOURS.extra : undefined), style);
    }
  }

  // Sign-off for whoever runs payroll
  keepTogether(doc, 70);
  doc.moveDown(0.5);
  const lineY = doc.y + 28;
  const third = pageWidth / 3;
  ["Checked by", "Signature", "Date"].forEach((label, i) => {
    const x = MARGIN + i * third;
    doc.moveTo(x, lineY).lineTo(x + third - 16, lineY).lineWidth(0.7).strokeColor(COLOURS.muted).stroke();
    doc.font("Body").fontSize(8).fillColor(COLOURS.muted).text(label.toUpperCase(), x, lineY + 5, { width: third - 16, lineBreak: false });
  });
  doc.y = lineY + 24;

  finishPdf(doc, pageWidth, `${r.businessName} · Payroll hours`);
  return done;
}
