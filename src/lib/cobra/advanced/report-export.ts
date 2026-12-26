/**
 * Etapa 64 — Geração de arquivos de relatório no servidor (sem dependências externas):
 * CSV (RFC 4180), PDF 1.4 textual e XLSX (OOXML real, ZIP sem compressão).
 * Funções puras, compartilhadas entre servidor e testes.
 */
import { buildCsv, safeFilename, type ReportFormat } from "./reports-rules";

export type ReportRow = Record<string, string | number>;

export interface ReportDocument {
  title: string;
  subtitle: string;
  summary: string;
  sections: Array<{ heading: string; lines: string[] }>;
  columns: string[];
  rows: ReportRow[];
}

function xmlEscape(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colName(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    chunks.push(local, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);
    offset += local.length + data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of [...chunks, ...central, end]) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function pdfEscape(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

export function buildPdfText(doc: ReportDocument): string {
  const headers = doc.columns;
  const colWidth = headers.length > 0 ? Math.max(6, Math.floor(92 / headers.length)) : 92;
  const pad = (v: unknown) => {
    const s = String(v ?? "");
    return s.length > colWidth ? `${s.slice(0, Math.max(1, colWidth - 1))}…` : s;
  };
  const lines: string[] = [];
  for (const section of doc.sections) {
    lines.push(`[${section.heading}]`);
    for (const l of section.lines) lines.push(`  ${l}`);
    lines.push("");
  }
  if (headers.length > 0) {
    lines.push(headers.map(pad).join(" | "));
    lines.push(headers.map(() => "-".repeat(Math.max(3, colWidth))).join("-+-"));
    for (const row of doc.rows) lines.push(headers.map((h) => pad(row[h])).join(" | "));
  }
  if (lines.length === 0) lines.push("(sem registros no período)");

  const linesPerPage = 46;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) pages.push(lines.slice(i, i + linesPerPage));
  if (pages.length === 0) pages.push(["(sem registros no período)"]);

  const objects: string[] = [];
  const pageIds: number[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((pageLines, pageIndex) => {
    const pageObjNum = objects.length + 1;
    const contentObjNum = pageObjNum + 1;
    pageIds.push(pageObjNum);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>`,
    );
    const ops: string[] = [];
    ops.push("BT /F1 14 Tf 40 800 Td (" + pdfEscape(doc.title) + ") Tj ET");
    ops.push("BT /F1 9 Tf 40 784 Td (" + pdfEscape(doc.subtitle) + ") Tj ET");
    ops.push("BT /F1 8 Tf 40 770 Td (" + pdfEscape(doc.summary.slice(0, 150)) + ") Tj ET");
    ops.push("BT /F1 7 Tf 40 756 Td (" + pdfEscape(`Página ${pageIndex + 1} de ${pages.length}`) + ") Tj ET");
    let y = 738;
    for (const line of pageLines) {
      ops.push(`BT /F1 7 Tf 40 ${y} Td (${pdfEscape(line)}) Tj ET`);
      y -= 15;
    }
    const stream = ops.join("\n");
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return pdf;
}

export function buildXlsxBase64(sheetName: string, columns: string[], rows: ReportRow[]): string {
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, "").slice(0, 28) || "Relatorio";
  const rowXml = (values: Array<string | number>, rowIndex: number) => {
    const cells = values
      .map((value, colIndex) => {
        const ref = `${colName(colIndex)}${rowIndex}`;
        if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
      })
      .join("");
    return `<row r="${rowIndex}">${cells}</row>`;
  };
  const bodyRows = [
    rowXml(columns, 1),
    ...rows.map((row, i) => rowXml(columns.map((c) => row[c] ?? ""), i + 2)),
  ].join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${bodyRows}</sheetData></worksheet>`;
  const files = [
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEscape(safeSheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    { name: "xl/worksheets/sheet1.xml", content: sheet },
  ];
  return bytesToBase64(buildZip(files));
}

export interface BuiltArtifact {
  filename: string;
  mime_type: string;
  content_text: string;
  size_bytes: number;
}

export function buildArtifact(doc: ReportDocument, format: ReportFormat, baseName: string): BuiltArtifact {
  const name = safeFilename(baseName);
  if (format === "csv") {
    const text = buildCsv(doc.columns, doc.rows);
    return { filename: `${name}.csv`, mime_type: "text/csv; charset=utf-8", content_text: text, size_bytes: text.length };
  }
  if (format === "xlsx") {
    const b64 = buildXlsxBase64(doc.title, doc.columns, doc.rows);
    return {
      filename: `${name}.xlsx`,
      mime_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      content_text: b64,
      size_bytes: Math.floor((b64.length * 3) / 4),
    };
  }
  const pdf = buildPdfText(doc);
  return { filename: `${name}.pdf`, mime_type: "application/pdf", content_text: pdf, size_bytes: pdf.length };
}
