import type { HistoryEntry, SheetResult } from "@/skytab/lib/skytab-sheet-types";

type StoredSheet = {
  name: string;
  data_text?: string | null;
  history?: unknown;
  current_index?: number | null;
};

/** Parse one delimiter per file, preserving quoted separators and multiline cells. */
export function parseSheetCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const counts = new Map([[",", 0], [";", 0], ["\t", 0]]);
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === '"') {
      if (quoted && source[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (c === "\n" || c === "\r") break;
      if (counts.has(c)) counts.set(c, counts.get(c)! + 1);
    }
  }
  const delimiter = [...counts].sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "";
  quoted = false;
  const finish = () => {
    row.push(cell);
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && c === delimiter) { row.push(cell); cell = ""; }
    else if (!quoted && (c === "\n" || c === "\r")) {
      finish();
      if (c === "\r" && source[i + 1] === "\n") i++;
    } else cell += c;
  }
  if (quoted) throw new Error("CSV invalide : guillemets non fermés.");
  finish();
  return rows;
}

export function sheetFromCsv(name: string, csv: string): SheetResult {
  const [headers = [], ...rows] = parseSheetCsv(csv);
  const width = Math.max(headers.length, ...rows.map((row) => row.length), 0);
  return {
    title: name, summary: "", formula: "", naturalFormula: "",
    columns: Array.from({ length: width }, (_, i) => ({
      label: headers[i] || `Colonne ${i + 1}`, align: "left", kind: "text",
    })),
    rows: rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? "")),
    steps: [], insights: [], suggestions: [], donut: null, line: null, charts: [],
  };
}

export function sheetToCsv(sheet: SheetResult): string {
  const escape = (cell: string) => /[",;\t\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return [sheet.columns.map((col) => col.label), ...sheet.rows]
    .map((row) => row.map(escape).join(",")).join("\n");
}

export function storedHistory(sheet: StoredSheet): HistoryEntry[] {
  return Array.isArray(sheet.history) ? sheet.history as HistoryEntry[] : [];
}

/** The displayed version is authoritative; raw data is a legacy fallback only. */
export function displayedSheet(sheet: StoredSheet): SheetResult | null {
  const history = storedHistory(sheet);
  const result = history[sheet.current_index ?? 0]?.result;
  return result ?? (sheet.data_text?.trim() ? sheetFromCsv(sheet.name, sheet.data_text) : null);
}

export function sheetCreation(name: string, csv: string) {
  const result = sheetFromCsv(name, csv);
  if (!result.columns.length) throw new Error("Le tableau doit contenir des colonnes.");
  return {
    data_text: sheetToCsv(result),
    history: [{ prompt: "Tableau créé par Aura", result, at: new Date().toISOString() }],
    current_index: 0,
  };
}

export function sheetAppend(sheet: StoredSheet, rows: string[][]) {
  const previous = displayedSheet(sheet);
  const width = Math.max(previous?.columns.length ?? 0, ...rows.map((row) => row.length));
  const result: SheetResult = {
    ...(previous ?? sheetFromCsv(sheet.name, "")),
    columns: Array.from({ length: width }, (_, i) => previous?.columns[i] ?? {
      label: `Colonne ${i + 1}`, align: "left", kind: "text",
    }),
    rows: [...(previous?.rows ?? []), ...rows].map((row) =>
      Array.from({ length: width }, (_, i) => row[i] ?? "")),
  };
  // Preserve every saved version, including redo versions.
  const history = [...storedHistory(sheet), {
    prompt: "Lignes ajoutées par Aura", result, at: new Date().toISOString(),
  }];
  return { history, current_index: history.length - 1, data_text: sheetToCsv(result) };
}
