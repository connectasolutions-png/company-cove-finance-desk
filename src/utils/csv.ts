/** Neutralize spreadsheet formulas before CSV quoting, including hidden prefixes. */
export function safeCsvText(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /^[\s\u0000-\u001f\u007f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text;
}

export function quotedCsvCell(value: unknown): string {
  return `"${safeCsvText(value).replace(/"/g, '""')}"`;
}