import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { money } from "@/engine/values";
import type { Lang } from "./schema";

export type Invoice = { number: string; heading: string; to: string; concept: string; amount: number; note: string; date: Date; lang: Lang };

const ink = rgb(0.078, 0.125, 0.169);
const soft = rgb(0.33, 0.4, 0.46);
const line = rgb(0.039, 0.31, 0.839);

/** The built-in fonts cover Western European text. Anything else becomes "?". */
const printable = (s: string, font: PDFFont) =>
  Array.from(s.replace(/\s+/g, " ").trim()).map((c) => { try { font.encodeText(c); return c; } catch { return "?"; } }).join("");

function wrap(s: string, font: PDFFont, size: number, width: number, max: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of s.split(" ")) {
    let rest = word;
    if (current && font.widthOfTextAtSize(`${current} ${rest}`, size) <= width) { current += ` ${rest}`; continue; }
    if (current) lines.push(current);
    while (font.widthOfTextAtSize(rest, size) > width) {
      let n = rest.length - 1;
      while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
      lines.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    current = rest;
  }
  if (current) lines.push(current);
  if (lines.length > max) return [...lines.slice(0, max - 1), `${lines[max - 1]!.slice(0, -3)}...`];
  return lines;
}

export async function renderPdf(d: Invoice): Promise<Buffer> {
  const t = (en: string, es: string) => (d.lang === "es" ? es : en);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([420, 595]);
  const left = 44;
  const right = 376;
  const put = (s: string, x: number, y: number, size: number, f = font, color = ink) => page.drawText(printable(s, f), { x, y, size, font: f, color });
  const putRight = (s: string, y: number, size: number, f = font, color = ink) => {
    const v = printable(s, f);
    page.drawText(v, { x: right - f.widthOfTextAtSize(v, size), y, size, font: f, color });
  };

  page.drawRectangle({ x: 0, y: 551, width: 420, height: 44, color: ink });
  page.drawText("Relevo", { x: left, y: 567, size: 15, font: bold, color: rgb(1, 1, 1) });
  const demo = t("DEMO - NOT A TAX DOCUMENT", "DEMOSTRACIÓN - SIN VALOR FISCAL");
  page.drawText(demo, { x: right - bold.widthOfTextAtSize(demo, 8), y: 569, size: 8, font: bold, color: rgb(1, 0.82, 0) });

  wrap(printable(d.heading, bold), bold, 28, right - left, 2).forEach((l, i) => put(l, left, 494 - i * 30, 28, bold));
  put(d.number, left, 440, 12, bold, line);
  putRight(new Intl.DateTimeFormat(d.lang === "es" ? "es-GT" : "en-US", { dateStyle: "long", timeZone: "UTC" }).format(d.date), 440, 11, font, soft);

  page.drawLine({ start: { x: left, y: 420 }, end: { x: right, y: 420 }, thickness: 6, color: line });
  for (const x of [left, right]) page.drawCircle({ x, y: 420, size: 8, color: rgb(1, 1, 1), borderColor: ink, borderWidth: 3 });

  put(t("For", "Para"), left, 382, 10, font, soft);
  wrap(printable(d.to, bold), bold, 14, right - left, 2).forEach((l, i) => put(l, left, 364 - i * 17, 14, bold));
  put(t("Description", "Descripción"), left, 312, 10, font, soft);
  wrap(printable(d.concept, font), font, 12, 210, 4).forEach((l, i) => put(l, left, 294 - i * 16, 12));
  putRight(money(d.amount), 294, 12);
  page.drawLine({ start: { x: left, y: 222 }, end: { x: right, y: 222 }, thickness: 1.5, color: ink });
  put("Total", left, 192, 12, bold);
  putRight(money(d.amount), 188, 24, bold);
  if (d.note) wrap(printable(d.note, font), font, 11, right - left, 3).forEach((l, i) => put(l, left, 140 - i * 15, 11, font, soft));
  put(t("All the data in this document is made up.", "Todos los datos de este documento son inventados."), left, 40, 8.5, font, soft);

  doc.setTitle(printable(`${d.heading} ${d.number}`, font));
  doc.setAuthor("Relevo");
  doc.setCreationDate(d.date);
  doc.setModificationDate(d.date);
  return Buffer.from(await doc.save());
}
