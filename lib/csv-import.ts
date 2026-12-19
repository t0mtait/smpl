/**
 * Robust, client-and-server compatible CSV parser and item importer for smpl.
 * Handles quoted cells, commas, semicolons, tabs, custom column names from
 * Notion, Excel, Google Sheets, Sortly, and smpl's own exports.
 */

import { normalizeCategory } from "./format.ts";

export interface ParsedCsvRow {
  name: string;
  brand?: string;
  category: string;
  subcategory?: string;
  quality?: string;
  status: "owned" | "purgatory" | "sold" | "donated" | "disposed" | "closed";
  currentValue: number | null;
  purchasePrice: number | null;
  purchaseDate: string | null;
  offloadedDate?: string | null;
  useFrequency: "daily" | "weekly" | "monthly" | "seasonal" | "rare" | "never" | "unknown";
  location?: string;
  description: string;
  priority: "auto" | "keep" | "get_rid";
  saleProceeds?: number | null;
}

export interface ParseResult {
  headers: string[];
  rows: ParsedCsvRow[];
  totalRows: number;
  skippedRows: number;
  warnings: string[];
}

/**
 * Parses raw CSV string into a 2D array of string cells.
 * Handles escaped quotes (""), newlines within quotes, and common delimiters.
 */
export function parseRawCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, ""); // Remove BOM if present
  if (!clean.trim()) return [];

  // Detect delimiter: check first non-empty line
  const firstLine = clean.split(/\r\n|\n|\r/)[0] || "";
  let delimiter = ",";
  const commas = (firstLine.match(/,/g) || []).length;
  const tabs = (firstLine.match(/\t/g) || []).length;
  const semicolons = (firstLine.match(/;/g) || []).length;
  if (tabs > commas && tabs > semicolons) delimiter = "\t";
  else if (semicolons > commas && semicolons > tabs) delimiter = ";";

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    const nextChar = clean[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote
          currentCell += '"';
          i++;
        } else {
          // Closing quote
          inQuotes = false;
        }
      } else {
        currentCell += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = "";
      } else if (char === "\r") {
        if (nextChar === "\n") i++;
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c.length > 0)) rows.push(currentRow);
        currentRow = [];
        currentCell = "";
      } else if (char === "\n") {
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c.length > 0)) rows.push(currentRow);
        currentRow = [];
        currentCell = "";
      } else {
        currentCell += char;
      }
    }
  }

  // Push final cell/row
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c.length > 0)) rows.push(currentRow);
  }

  return rows;
}

/**
 * Clean numeric currency strings: "$1,240.50", "€ 45", "1200", "free", "0" -> number | null
 */
export function parseCurrency(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().toLowerCase();
  if (!s || s === "—" || s === "-" || s === "n/a" || s === "null" || s === "unknown") return null;
  if (s === "free" || s === "zero" || s === "$0" || s === "0") return 0;

  // Remove currency signs, commas, spaces
  const cleaned = s.replace(/[^0-9.-]/g, "");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

/**
 * Parse usage frequency string into valid smpl frequencies
 */
export function parseFrequency(val: unknown): ParsedCsvRow["useFrequency"] {
  if (!val) return "monthly";
  const s = String(val).trim().toLowerCase();
  if (s.includes("day") || s.includes("daily") || s.includes("heavy") || s.includes("constant")) return "daily";
  if (s.includes("week")) return "weekly";
  if (s.includes("month") || s.includes("occasional") || s.includes("regular")) return "monthly";
  if (s.includes("season")) return "seasonal";
  if (s.includes("rare") || s.includes("seldom") || s.includes("hardly")) return "rare";
  if (s.includes("never") || s.includes("unused") || s.includes("none")) return "never";
  return "monthly";
}

/**
 * Parse status string into valid smpl status
 */
export function parseStatus(val: unknown): ParsedCsvRow["status"] {
  if (!val) return "owned";
  const s = String(val).trim().toLowerCase();
  if (s.includes("sold")) return "sold";
  if (s.includes("donat")) return "donated";
  if (s.includes("dispos") || s.includes("trash") || s.includes("throw") || s.includes("toss")) return "disposed";
  if (s.includes("purgator") || s.includes("holding") || s.includes("quarantine")) return "purgatory";
  if (s.includes("close")) return "closed";
  return "owned";
}

/**
 * Normalize date string to YYYY-MM-DD or standard quarterly format
 */
export function parseDate(val: unknown): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (!s || s === "—" || s === "-") return null;

  // Check YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // Check YYYY-MM
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;

  // Check Quarter format like Q3 2024 or 2024-Q3
  const qMatch = s.match(/(?:Q([1-4])\s*(\d{4}))|(?:(\d{4})\s*[-/]?\s*Q([1-4]))/i);
  if (qMatch) {
    const quarter = qMatch[1] || qMatch[4];
    const year = qMatch[2] || qMatch[3];
    const month = (parseInt(quarter, 10) - 1) * 3 + 1;
    return `${year}-${String(month).padStart(2, "0")}-01`;
  }

  // Attempt JavaScript Date parsing
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return null;
}

/**
 * Maps CSV column index to known schema attributes
 */
export function identifyColumns(headerRow: string[]): Record<string, number> {
  const mapping: Record<string, number> = {};

  headerRow.forEach((col, idx) => {
    const c = col.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

    if (["name", "item", "title", "itemname", "product"].includes(c)) mapping.name = idx;
    else if (["brand", "make", "manufacturer"].includes(c)) mapping.brand = idx;
    else if (["category", "cat", "folder", "type"].includes(c) && mapping.category === undefined) mapping.category = idx;
    else if (["subcategory", "subcat", "sub", "subtype"].includes(c)) mapping.subcategory = idx;
    else if (["quality", "condition", "grade"].includes(c)) mapping.quality = idx;
    else if (["status", "state", "disposition"].includes(c)) mapping.status = idx;
    else if (["currentvalue", "value", "price", "estvalue", "marketvalue", "resalevalue"].includes(c)) mapping.currentValue = idx;
    else if (["purchaseprice", "paid", "cost", "boughtfor", "paidallin", "purchasecost"].includes(c)) mapping.purchasePrice = idx;
    else if (["purchasedate", "acquired", "dateacquired", "boughtdate", "datebought", "date"].includes(c)) mapping.purchaseDate = idx;
    else if (["offloadeddate", "dateoffloaded", "datesold", "eol", "solddate"].includes(c)) mapping.offloadedDate = idx;
    else if (["usage", "frequency", "usagefrequency", "usefrequency", "howoften"].includes(c)) mapping.useFrequency = idx;
    else if (["location", "room", "place", "where", "stored"].includes(c)) mapping.location = idx;
    else if (["notes", "description", "details", "comments", "memo"].includes(c)) mapping.description = idx;
    else if (["priority", "scoreoverride"].includes(c)) mapping.priority = idx;
    else if (["proceeds", "received", "saleamount", "amountreceived"].includes(c)) mapping.saleProceeds = idx;
  });

  return mapping;
}

/**
 * Parses full CSV input into typed smpl items
 */
export function parseInventoryCsv(csvText: string): ParseResult {
  const table = parseRawCsv(csvText);
  if (table.length === 0) {
    return { headers: [], rows: [], totalRows: 0, skippedRows: 0, warnings: ["Empty CSV file"] };
  }

  const headerRow = table[0];
  const colMap = identifyColumns(headerRow);
  const warnings: string[] = [];

  // Fallback: if 'name' not identified, try first column
  if (colMap.name === undefined) {
    colMap.name = 0;
    warnings.push("Could not find a 'Name' header column; using column 1 as item name.");
  }

  const rows: ParsedCsvRow[] = [];
  let skippedRows = 0;

  for (let i = 1; i < table.length; i++) {
    const raw = table[i];
    const name = (colMap.name !== undefined ? raw[colMap.name] : "")?.trim();
    if (!name) {
      skippedRows++;
      continue;
    }

    const brand = colMap.brand !== undefined ? raw[colMap.brand]?.trim() : undefined;
    const rawCat = colMap.category !== undefined ? raw[colMap.category]?.trim() : "";
    const category = rawCat ? normalizeCategory(rawCat) : "misc";
    const subcategory = colMap.subcategory !== undefined ? raw[colMap.subcategory]?.trim() : undefined;
    const quality = colMap.quality !== undefined ? raw[colMap.quality]?.trim() : undefined;
    const status = colMap.status !== undefined ? parseStatus(raw[colMap.status]) : "owned";
    const currentValue = colMap.currentValue !== undefined ? parseCurrency(raw[colMap.currentValue]) : null;
    const purchasePrice = colMap.purchasePrice !== undefined ? parseCurrency(raw[colMap.purchasePrice]) : null;
    const purchaseDate = colMap.purchaseDate !== undefined ? parseDate(raw[colMap.purchaseDate]) : null;
    const offloadedDate = colMap.offloadedDate !== undefined ? parseDate(raw[colMap.offloadedDate]) : null;
    const useFrequency = colMap.useFrequency !== undefined ? parseFrequency(raw[colMap.useFrequency]) : "monthly";
    const location = colMap.location !== undefined ? raw[colMap.location]?.trim() : undefined;
    const description = colMap.description !== undefined ? raw[colMap.description]?.trim() : "";
    const saleProceeds = colMap.saleProceeds !== undefined ? parseCurrency(raw[colMap.saleProceeds]) : null;

    let priority: ParsedCsvRow["priority"] = "auto";
    if (colMap.priority !== undefined) {
      const p = raw[colMap.priority]?.toLowerCase().trim();
      if (p === "keep") priority = "keep";
      else if (p === "get_rid" || p === "toss" || p === "sell") priority = "get_rid";
    }

    rows.push({
      name,
      brand,
      category,
      subcategory,
      quality,
      status,
      // A column that was never present stays unknown. Falling back to the
      // purchase price here would record a value the file never claimed.
      currentValue,
      purchasePrice,
      purchaseDate,
      offloadedDate,
      useFrequency,
      location,
      description,
      priority,
      saleProceeds,
    });
  }

  return {
    headers: headerRow,
    rows,
    totalRows: rows.length,
    skippedRows,
    warnings,
  };
}

export const SAMPLE_CSV_TEMPLATE = `Name,Brand,Category,Subcategory,Status,Current Value,Purchase Price,Usage Frequency,Location,Notes
Noise-Cancelling Headphones,Sony,tech,audio,owned,180,350,daily,Office Desk,Purchased on sale
Winter Down Parka,Patagonia,clothing,outerwear,owned,220,300,seasonal,Hall Closet,Very warm
Espresso Grinder,Eureka,kitchen,appliances,owned,300,450,daily,Kitchen Counter,Mignon Specialita
Vintage Film Camera,Olympus,tech,cameras,purgatory,60,120,rare,Storage Box,Testing if I still shoot 35mm
Hiking Daypack,Osprey,outdoor,gear,owned,75,110,monthly,Garage Shelf,Stratos 24L
`;
