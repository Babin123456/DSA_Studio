const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const PLAIN_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

function neutralizeCsvFormula(value: string): string {
  if (!FORMULA_PREFIX_RE.test(value)) return value;
  if (value.startsWith("-") && PLAIN_NUMBER_RE.test(value)) return value;
  return `'${value}`;
}

export function formatCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";

  let text: string;
  if (typeof value === "string") {
    text = neutralizeCsvFormula(value);
  } else if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    text = String(value);
  } else if (value instanceof Date) {
    text = value.toISOString();
  } else if (Array.isArray(value)) {
    text = neutralizeCsvFormula(value.map((item) => String(item ?? "")).join(";"));
  } else {
    text = neutralizeCsvFormula(JSON.stringify(value));
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function serializeCsv(
  columns: readonly string[],
  rows: readonly Record<string, unknown>[],
): string {
  const header = columns.map((col) => formatCsvCell(col)).join(",");
  const lines = rows.map((row) => columns.map((col) => formatCsvCell(row[col])).join(","));
  return [header, ...lines].join("\r\n") + "\r\n";
}

export function parseCsv(input: string): {
  columns: string[];
  rows: Record<string, string>[];
} {
  const records: string[][] = [];
  let currentRecord: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRecord.push(currentField);
      currentField = "";
    } else if (ch === "\r") {
      if (input[i + 1] === "\n") i++;
      currentRecord.push(currentField);
      records.push(currentRecord);
      currentRecord = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRecord.push(currentField);
      records.push(currentRecord);
      currentRecord = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRecord.length > 0) {
    currentRecord.push(currentField);
    records.push(currentRecord);
  }

  if (records.length === 0) {
    return { columns: [], rows: [] };
  }

  const columns = records[0];
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < records.length; r++) {
    const rec = records[r];
    if (rec.length === 1 && rec[0] === "") continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < columns.length; c++) {
      obj[columns[c]] = rec[c] ?? "";
    }
    rows.push(obj);
  }

  return { columns, rows };
}
