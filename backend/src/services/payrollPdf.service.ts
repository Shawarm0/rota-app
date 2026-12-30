import { COLOURS, MARGIN, createPdf, drawCards, drawHeader, drawTable, finishPdf, hours, keepTogether, sectionTitle, sizeColumns } from "../lib/pdf.js";
import { term } from "../lib/terms.js";

// Hours for payroll (approved clocked ones, or the published rota's without clocking in), laid out like the hours report

export interface PayrollPerson {
  name: string;
  stores: string[];
  shifts: number;
  minutes: number;
  pence: number;
  // Hourly rates used (pence); several when pay changed during the period
  rates: number[];
  noRate: boolean;
  // Their salary, e.g. "£2,000 a month"; its pay is in pence
  salary?: string | null;
}

export interface PayrollShift {
  date: string;
  name: string;
  store: string;
  rota: string;
  clocked: string;
  breakMinutes: number;
  minutes: number;
  // Hourly rate in pence (owners only)
  rate?: number | null;
  // Covered by their salary
  salaried?: boolean;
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
  // Whether hours were clocked; otherwise they're the rota's
  clocks: boolean;
  people: PayrollPerson[];
  // Every approved shift, when asked for
  shifts: PayrollShift[] | null;
  // Entries in the period not approved yet (left out)
  waiting: number;
}

// Where the hours come from
const basis = (clocks: boolean) =>
  clocks ? "Approved hours only. Paid hours are clocked time less breaks." : "Hours are each shift's times on the published rota.";
const money = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// "£12.21", "£12.21–£12.71", "£2,000 a month", or both when they changed from one to the other
const rateText = (p: Pick<PayrollPerson, "rates" | "salary">) => {
  const parts: string[] = [];
  if (p.rates.length) {
    const lo = Math.min(...p.rates);
    const hi = Math.max(...p.rates);
    parts.push(lo === hi ? money(lo) : `${money(lo)}–${money(hi)}`);
  }
  if (p.salary) parts.push(p.salary);
  return parts.join(" + ") || "No rate";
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
    ...(r.clocks ? [{ label: "Not approved", value: String(r.waiting), colour: r.waiting ? COLOURS.bad : undefined }] : []),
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
    `${basis(r.clocks)}${r.showPay && r.people.some((p) => p.salary) ? " Salaries are paid for the period whatever the hours." : ""}${noRate ? " Hours with no pay rate aren't in gross pay." : ""}`,
  );
  if (!r.people.length) {
    doc.font("Body").fontSize(10).fillColor(COLOURS.muted).text(r.clocks ? "No approved hours in this period." : "No shifts in this period.");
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
        { label: term.Stores, grow: true },
        { label: "Shifts", align: "right" },
        { label: "Paid hrs", align: "right" },
        ...(r.showPay ? [{ label: "Pay rate", align: "right" as const }, { label: "Gross pay", align: "right" as const }] : []),
      ],
      rows,
      totals,
    );
    drawTable(doc, pageWidth, columns, rows, totals, (col, cell) => (col.label === "Pay rate" && cell === "No rate" ? COLOURS.bad : undefined));
  }

  if (r.shifts) {
    const changed = r.shifts.some((s) => s.changed);
    sectionTitle(doc, "Every shift", changed ? "* Times changed by a manager, or a clock-out the person undid." : undefined);
    if (!r.shifts.length) {
      doc.font("Body").fontSize(10).fillColor(COLOURS.muted).text(r.clocks ? "No approved hours in this period." : "No shifts in this period.");
      doc.moveDown(1);
    } else {
      const style = { fontSize: 8.5, padding: 6 };
      const rows = r.shifts.map((s) => [
        dayText(s.date),
        s.name,
        s.store || "—",
        s.rota || "Not on rota",
        ...(r.clocks ? [`${s.clocked}${s.changed ? " *" : ""}`, s.breakMinutes ? `${s.breakMinutes}m` : "—"] : []),
        hours(s.minutes / 60),
        ...(r.showPay ? [s.salaried ? "Salary" : s.pence === null ? "—" : money(s.pence)] : []),
      ]);
      const columns = sizeColumns(
        doc,
        pageWidth,
        [
          { label: "Date" },
          { label: "Employee", grow: true },
          { label: term.Store, grow: true },
          { label: "Rota" },
          ...(r.clocks ? [{ label: "Clocked" }, { label: "Break", align: "right" as const }] : []),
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

// One person's hours and pay for the period, every shift listed, ready to print and sign
export interface PersonPdf {
  businessName: string;
  storesLabel: string;
  generatedBy: string;
  from: string;
  to: string;
  showPay: boolean;
  clocks: boolean;
  waiting: number;
  name: string;
  rates: number[];
  noRate: boolean;
  salary: string | null;
  // Salary owed for the period
  salaryPence: number;
  shifts: PayrollShift[];
}

export function renderPersonPdf(r: PersonPdf): Promise<Buffer> {
  const { doc, done, pageWidth } = createPdf(`${r.name}: hours ${r.from} to ${r.to}`);
  drawHeader(doc, {
    title: r.name,
    businessName: `${r.businessName} · ${r.showPay ? "Hours and pay" : "Hours worked"}`,
    from: r.from,
    to: r.to,
    storesLabel: r.storesLabel,
    generatedBy: r.generatedBy,
  });

  const minutes = r.shifts.reduce((m, s) => m + s.minutes, 0);
  const pence = r.shifts.reduce((m, s) => m + (s.pence ?? 0), 0) + r.salaryPence;
  const rotaShifts = r.shifts.filter((s) => s.rota).length;
  const rate = rateText(r);
  drawCards(doc, pageWidth, [
    { label: "Paid hours", value: hours(minutes / 60) },
    ...(r.showPay
      ? [
          { label: r.salary ? (r.rates.length ? "Pay" : "Salary") : "Hourly rate", value: rate, colour: rate === "No rate" ? COLOURS.bad : undefined },
          { label: "Gross pay", value: r.noRate && !pence ? "—" : money(pence) },
        ]
      : []),
    { label: "Shifts", value: String(r.shifts.length) },
    ...(r.showPay || !r.clocks ? [] : [{ label: "Not on rota", value: String(r.shifts.length - rotaShifts), colour: r.shifts.length > rotaShifts ? COLOURS.extra : undefined }]),
    ...(r.clocks ? [{ label: "Not approved", value: String(r.waiting), colour: r.waiting ? COLOURS.bad : undefined }] : []),
  ]);

  if (r.waiting) {
    doc.font("Body-Bold").fontSize(9.5).fillColor(COLOURS.bad)
      .text(`${r.waiting} ${r.waiting === 1 ? "entry in this period isn't" : "entries in this period aren't"} approved yet, so ${r.waiting === 1 ? "it isn't" : "they aren't"} included. Approve ${r.waiting === 1 ? "it" : "them"} on Timesheets and export again.`, MARGIN, doc.y - 12, { width: pageWidth });
    doc.moveDown(1.2);
  }

  const changed = r.shifts.some((s) => s.changed);
  const notes = [
    basis(r.clocks),
    r.showPay && r.salary ? "The salary is paid for the period whatever the hours." : "",
    r.showPay && r.noRate ? "Hours with no pay rate aren't in gross pay." : "",
    changed ? "* Times changed by a manager, or a clock-out undone." : "",
  ].filter(Boolean);
  sectionTitle(doc, r.clocks ? "Shifts worked" : "Shifts", notes.join(" "));
  const salaryLine = r.showPay && r.salaryPence > 0;
  if (!r.shifts.length && !salaryLine) {
    doc.font("Body").fontSize(10).fillColor(COLOURS.muted).text(r.clocks ? "No approved hours in this period." : "No shifts in this period.");
    doc.moveDown(1);
  } else {
    const multiStore = new Set(r.shifts.map((s) => s.store)).size > 1;
    const rows = r.shifts.map((s) => [
      dayText(s.date),
      ...(multiStore ? [s.store || "—"] : []),
      s.rota || "Not on rota",
      ...(r.clocks ? [`${s.clocked}${s.changed ? " *" : ""}`, s.breakMinutes ? `${s.breakMinutes}m` : "—"] : []),
      hours(s.minutes / 60),
      ...(r.showPay ? (s.salaried ? ["Salary", "—"] : [s.rate == null ? "No rate" : money(s.rate), s.pence === null ? "—" : money(s.pence)]) : []),
    ]);
    // The salary for the period, as its own line so the pay column adds up
    if (salaryLine) rows.push(["Salary", ...(multiStore ? [""] : []), "", ...(r.clocks ? ["", ""] : []), "", r.salary ?? "", money(r.salaryPence)]);
    const totals = ["Total", ...(multiStore ? [""] : []), "", ...(r.clocks ? ["", ""] : []), hours(minutes / 60), ...(r.showPay ? ["", money(pence)] : [])];
    // Pay adds two columns, so the text gets a little smaller
    const style = r.showPay || multiStore ? { fontSize: 8.5, padding: 6 } : {};
    const columns = sizeColumns(
      doc,
      pageWidth,
      [
        { label: "Date", grow: true },
        ...(multiStore ? [{ label: term.Store, grow: true }] : []),
        { label: "Rota", grow: true },
        ...(r.clocks ? [{ label: "Clocked", grow: true }, { label: "Break", align: "right" as const }] : []),
        { label: "Paid hrs", align: "right" as const },
        ...(r.showPay ? [{ label: "Rate", align: "right" as const }, { label: "Pay", align: "right" as const }] : []),
      ],
      rows,
      totals,
      style,
    );
    drawTable(
      doc,
      pageWidth,
      columns,
      rows,
      totals,
      (col, cell) => (col.label === "Rota" && cell === "Not on rota" ? COLOURS.extra : col.label === "Rate" && cell === "No rate" ? COLOURS.bad : undefined),
      style,
    );
  }

  // Both sides can sign it off
  keepTogether(doc, 70);
  doc.moveDown(0.5);
  const lineY = doc.y + 28;
  const third = pageWidth / 3;
  ["Employee signature", "Manager signature", "Date"].forEach((label, i) => {
    const x = MARGIN + i * third;
    doc.moveTo(x, lineY).lineTo(x + third - 16, lineY).lineWidth(0.7).strokeColor(COLOURS.muted).stroke();
    doc.font("Body").fontSize(8).fillColor(COLOURS.muted).text(label.toUpperCase(), x, lineY + 5, { width: third - 16, lineBreak: false });
  });
  doc.y = lineY + 24;

  finishPdf(doc, pageWidth, `${r.businessName} · ${r.name}`);
  return done;
}
