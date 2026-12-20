import PDFDocument from "pdfkit";
import { createRequire } from "module";

// The look shared by Rota's printable reports (hours report, payroll hours): a coloured top edge, title and
// period, summary cards, striped tables that carry on across pages, and a footer with page numbers.

// DejaVu Sans covers accented Latin, Greek, Cyrillic and Vietnamese names; PDFKit's built-in Helvetica only
// covers Western European characters
const require = createRequire(import.meta.url);
const FONTS = {
  regular: require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf"),
  bold: require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf"),
};

export const COLOURS = {
  accent: "#4F46E5",
  text: "#111827",
  muted: "#6B7280",
  border: "#E5E7EB",
  stripe: "#F9FAFB",
  extra: "#D97706",
  bad: "#DC2626",
};
export const MARGIN = 48;
const ROW_HEIGHT = 22;
const FOOTER_SPACE = 40;

export interface Column {
  label: string;
  width: number;
  align?: "left" | "right";
}

export type Doc = PDFKit.PDFDocument;

// Columns sized to what's in them. Each gets room for its longest cell; any space left over goes
// to the "grow" columns (names, stores), and if the page is too narrow those shrink and cut off first.
export function sizeColumns(
  doc: Doc,
  pageWidth: number,
  specs: (Omit<Column, "width"> & { grow?: boolean })[],
  rows: string[][],
  totals?: string[],
  style: { fontSize?: number; padding?: number } = {},
): Column[] {
  const pad = (style.padding ?? 8) * 2;
  const natural = specs.map((spec, i) => {
    doc.font("Body-Bold").fontSize(8);
    let width = doc.widthOfString(spec.label.toUpperCase());
    doc.font("Body").fontSize(style.fontSize ?? 9.5);
    for (const row of rows) width = Math.max(width, doc.widthOfString(row[i] ?? ""));
    if (totals) {
      doc.font("Body-Bold");
      width = Math.max(width, doc.widthOfString(totals[i] ?? ""));
    }
    return Math.ceil(width) + pad;
  });
  const growing = specs.map((s) => !!s.grow);
  const growTotal = natural.reduce((sum, w, i) => sum + (growing[i] ? w : 0), 0);
  const fixedTotal = natural.reduce((sum, w, i) => sum + (growing[i] ? 0 : w), 0);
  const room = pageWidth - fixedTotal;
  // Too tight: the widest growing columns give way first, so one long name can't squeeze out the rest
  let cap = Infinity;
  if (growTotal > room) {
    const widths = natural.filter((_, i) => growing[i]).sort((x, y) => y - x);
    for (let k = 1; k <= widths.length; k++) {
      const rest = widths.slice(k).reduce((sum, w) => sum + w, 0);
      cap = Math.max(pad + 24, (room - rest) / k);
      if (k === widths.length || cap >= widths[k]) break;
    }
  }
  return specs.map(({ grow: _grow, ...spec }, i) => {
    if (!growing[i] || growTotal === 0) {
      // Nothing can grow: spread any spare space evenly
      const spare = growTotal === 0 ? (pageWidth - fixedTotal) / specs.length : 0;
      return { ...spec, width: natural[i] + spare };
    }
    // Room to spare: share it in proportion to the contents
    if (growTotal <= room) return { ...spec, width: (room * natural[i]) / growTotal };
    return { ...spec, width: Math.min(natural[i], cap) };
  });
}

export const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const hours = (value: number) => value.toFixed(2);

export function createPdf(title: string) {
  const doc = new PDFDocument({ size: "A4", margin: MARGIN, bufferPages: true, info: { Title: title } });
  doc.registerFont("Body", FONTS.regular);
  doc.registerFont("Body-Bold", FONTS.bold);
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  return { doc, done, pageWidth: doc.page.width - MARGIN * 2 };
}

const bottom = (doc: Doc) => doc.page.height - MARGIN - FOOTER_SPACE;

export function drawHeader(doc: Doc, h: { title: string; businessName: string; from: string; to: string; storesLabel: string; generatedBy: string }) {
  doc.rect(0, 0, doc.page.width, 6).fill(COLOURS.accent);
  doc.fillColor(COLOURS.text).font("Body-Bold").fontSize(22).text(h.title, MARGIN, MARGIN);
  doc.font("Body").fontSize(11).fillColor(COLOURS.muted).text(h.businessName, MARGIN, doc.y + 2);
  doc.moveDown(0.6);
  doc.fillColor(COLOURS.text).font("Body-Bold").fontSize(11)
    .text(`${formatDate(h.from)} – ${formatDate(h.to)}`, { continued: true })
    .font("Body").fillColor(COLOURS.muted).text(`   ·   ${h.storesLabel}`);
  const generated = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  doc.fontSize(9).text(`Generated ${generated} by ${h.generatedBy}`);
  doc.moveDown(1.2);
}

// A row of figures in outlined boxes
export function drawCards(doc: Doc, pageWidth: number, cards: { label: string; value: string; colour?: string }[]) {
  const gap = 10;
  const cardWidth = (pageWidth - gap * (cards.length - 1)) / cards.length;
  const cardTop = doc.y;
  cards.forEach((card, i) => {
    const x = MARGIN + i * (cardWidth + gap);
    doc.roundedRect(x, cardTop, cardWidth, 54, 6).lineWidth(1).strokeColor(COLOURS.border).stroke();
    doc.font("Body").fontSize(8).fillColor(COLOURS.muted).text(card.label.toUpperCase(), x + 10, cardTop + 10, { width: cardWidth - 20 });
    // A long figure (e.g. £12,345.67) gets smaller rather than wrapping
    let size = 16;
    while (size > 9 && doc.font("Body-Bold").fontSize(size).widthOfString(card.value) > cardWidth - 20) size -= 1;
    doc.font("Body-Bold").fontSize(size).fillColor(card.colour ?? COLOURS.text).text(card.value, x + 10, cardTop + 26 + (16 - size) / 2, { width: cardWidth - 20 });
  });
  doc.y = cardTop + 54 + 24;
}

export function sectionTitle(doc: Doc, title: string, note?: string) {
  if (doc.y + 60 > bottom(doc)) doc.addPage();
  doc.font("Body-Bold").fontSize(12).fillColor(COLOURS.text).text(title, MARGIN, doc.y);
  if (note) doc.font("Body").fontSize(8.5).fillColor(COLOURS.muted).text(note);
  doc.moveDown(0.5);
}

// A table that starts a new page (repeating its header) when it runs out of room. `colour` can pick a colour
// for a body cell, e.g. extra hours in amber.
export function drawTable(
  doc: Doc,
  pageWidth: number,
  columns: Column[],
  rows: string[][],
  totals?: string[],
  colour?: (column: Column, cell: string) => string | undefined,
  // Busy tables can use smaller text and tighter cells
  style: { fontSize?: number; padding?: number } = {},
) {
  const bodySize = style.fontSize ?? 9.5;
  const pad = style.padding ?? 8;
  // Cells never wrap: anything too long for its column ends in "…"
  const fit = (text: string, width: number) => {
    if (doc.widthOfString(text) <= width) return text;
    let t = text;
    while (t.length > 1 && doc.widthOfString(`${t}…`) > width) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };
  const drawRow = (cells: string[], y: number, opts: { header?: boolean; total?: boolean; stripe?: boolean }) => {
    if (opts.header) doc.rect(MARGIN, y, pageWidth, ROW_HEIGHT).fill("#F3F4F6");
    else if (opts.stripe) doc.rect(MARGIN, y, pageWidth, ROW_HEIGHT).fill(COLOURS.stripe);
    if (opts.total) doc.moveTo(MARGIN, y).lineTo(MARGIN + pageWidth, y).lineWidth(1.2).strokeColor(COLOURS.text).stroke();
    let x = MARGIN;
    cells.forEach((cell, i) => {
      const col = columns[i];
      const tint = opts.header ? undefined : colour?.(col, cell);
      doc
        .font(opts.header || opts.total ? "Body-Bold" : "Body")
        .fontSize(opts.header ? 8 : bodySize)
        .fillColor(opts.header ? COLOURS.muted : tint ?? COLOURS.text);
      doc.text(fit(opts.header ? cell.toUpperCase() : cell, col.width - pad * 2), x + pad, y + (opts.header ? 7.5 : 6.5 + (9.5 - bodySize) / 2), {
          width: col.width - pad * 2,
          align: col.align ?? "left",
          lineBreak: false,
          ellipsis: true,
        });
      x += col.width;
    });
  };

  const header = columns.map((c) => c.label);
  let y = doc.y;
  drawRow(header, y, { header: true });
  y += ROW_HEIGHT;
  rows.forEach((cells, i) => {
    if (y + ROW_HEIGHT > bottom(doc)) {
      doc.addPage();
      y = MARGIN;
      drawRow(header, y, { header: true });
      y += ROW_HEIGHT;
    }
    drawRow(cells, y, { stripe: i % 2 === 1 });
    y += ROW_HEIGHT;
  });
  if (totals) {
    if (y + ROW_HEIGHT > bottom(doc)) {
      doc.addPage();
      y = MARGIN;
    }
    drawRow(totals, y, { total: true });
    y += ROW_HEIGHT;
  }
  doc.y = y + 22;
}

// "Business · Report name" and page numbers on every page, then finish the file
export function finishPdf(doc: Doc, pageWidth: number, label: string) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const y = doc.page.height - MARGIN - 12;
    doc.moveTo(MARGIN, y - 8).lineTo(doc.page.width - MARGIN, y - 8).lineWidth(0.5).strokeColor(COLOURS.border).stroke();
    doc.font("Body").fontSize(8).fillColor(COLOURS.muted);
    doc.text(label, MARGIN, y, { lineBreak: false });
    doc.text(`Page ${i + 1} of ${range.count}`, MARGIN, y, { width: pageWidth, align: "right", lineBreak: false });
  }
  doc.end();
}

export const keepTogether = (doc: Doc, height: number) => {
  if (doc.y + height > bottom(doc)) doc.addPage();
};
