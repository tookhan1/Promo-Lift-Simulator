/**
 * ============================================================================
 * CSV INGEST & CLEANING PIPELINE: src/utils/csvIngest.ts
 * ============================================================================
 * Excel / Python Analogy:
 *   - Think of this file as a lightweight Power Query / pandas data-cleaning
 *     script that runs 100% inside the browser:
 *       1. Parse raw CSV text (handles quoted commas like "Chips, Sea Salt")
 *       2. Validate strict required column headers
 *       3. Clean formatting quirks ("$6.49", "4,200", "15%", blank rows, dupes)
 *       4. Report every fix, skipped, replaced and suspicious row before loading
 */

import { skuRowKey, type SKU } from '../data/skus.ts';

/** Strict required header columns (order does not matter; casing/spaces are trimmed) */
export const REQUIRED_CSV_HEADERS = [
  'sku_id',
  'sku_name',
  'category',
  'retailer',
  'base_price',
  'unit_cost',
  'baseline_weekly_units',
  'lift_multiplier',
] as const;

export const OPTIONAL_CSV_HEADERS = ['planned_discount_pct'] as const;

export interface CsvImportReport {
  /** Cleaned, validated SKU rows ready for the simulator */
  skus: SKU[];
  /** Fatal schema errors (e.g., missing required header) that block import */
  fatalErrors: string[];
  /** Row-level warnings (rows skipped because of invalid values) */
  rowWarnings: string[];
  /** Rows replaced by a later row with the same sku_id + retailer */
  replacedRows: string[];
  /** Rows that were loaded but contain a value worth double-checking */
  valueWarnings: string[];
  /** Human-readable log of automatic data-cleaning steps applied */
  cleaningActions: string[];
  /** Original non-empty data row count seen before skipping/deduplicating */
  totalRowsRead: number;
}

/** Lift multipliers above this are far outside typical CPG values (roughly 1 to 5) */
const MAX_TYPICAL_LIFT = 10;

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (""),
 * CRLF/LF line endings, and commas inside quoted values.
 * A quote only opens a quoted value at the start of a cell, so an inch mark
 * inside a name (Pizza 12" Cheese) stays as plain text.
 * `unclosedQuoteRow` is the row where a quote was opened but never closed.
 */
function parseCsvMatrix(rawText: string): {
  rows: string[][];
  unclosedQuoteRow: number | null;
} {
  // Strip UTF-8 BOM often added by Microsoft Excel exports
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let quoteOpenedAtRow = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.trim().length === 0) {
      inQuotes = true;
      quoteOpenedAtRow = rows.length + 1;
      currentCell = '';
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  // Push trailing cell/row if file does not end with a newline
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return { rows, unclosedQuoteRow: inQuotes ? quoteOpenedAtRow : null };
}

/**
 * Turns the bytes of an uploaded file into text. Excel can save two kinds of CSV:
 * "CSV UTF-8" and plain "CSV", which uses the older Windows alphabet. Reading the second
 * as the first would lose the "è" in "Crème".
 */
export function decodeCsvFile(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Normalizes column header names: trims whitespace and lowercases */
function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, '_');
}

/**
 * Cleans numeric strings copied from Excel (e.g., "$6.49", "4,200", "15%", "3.2x")
 * and returns both the parsed number and whether formatting symbols were stripped.
 * Commas are only accepted as thousands separators. "6,49" is rejected (NaN) rather
 * than silently becoming 649.
 */
function parseCleanNumber(raw: string): { value: number; wasCleaned: boolean } {
  const trimmed = raw.trim();
  const hasFormatting = /[$,%\s]|\bx$/i.test(trimmed);
  const cleaned = trimmed.replace(/[$%\s]/g, '').replace(/x$/i, '');
  const hasBadComma =
    cleaned.includes(',') && !/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned);
  if (cleaned.length === 0 || hasBadComma) {
    return { value: Number.NaN, wasCleaned: false };
  }
  return { value: Number(cleaned.replace(/,/g, '')), wasCleaned: hasFormatting };
}

/** Explains a rejected number, pointing out decimal commas when that is the cause */
function describeBadNumber(column: string, raw: string, rule: string): string {
  const value = raw.trim();
  if (value.length === 0) return `${column} is blank. It ${rule}.`;
  const hint = value.includes(',') ? ' Use a dot for decimals, such as 6.49.' : '';
  return `${column} "${value}" is not usable. It ${rule}.${hint}`;
}

/** Cleans uniform ALL CAPS or all lowercase labels (e.g. "walmart" -> "Walmart") */
function normalizeLabel(raw: string): { value: string; wasCleaned: boolean } {
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  const isAllUpper = collapsed === collapsed.toUpperCase() && /[A-Z]/.test(collapsed);
  const isAllLower = collapsed === collapsed.toLowerCase() && /[a-z]/.test(collapsed);

  if (!isAllUpper && !isAllLower) {
    return { value: collapsed, wasCleaned: collapsed !== raw };
  }

  const titleCased = collapsed
    .toLowerCase()
    .replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (_m, before: string, letter: string) =>
      before + letter.toUpperCase()
    );

  return { value: titleCased, wasCleaned: titleCased !== raw };
}

/** Like normalizeLabel, but keeps short all-caps retailer names such as HEB or CVS */
function normalizeRetailer(raw: string): { value: string; wasCleaned: boolean } {
  const trimmed = raw.trim();
  if (/^[A-Z&-]{2,5}$/.test(trimmed) && trimmed.replace(/[^A-Z]/g, '').length <= 4) {
    return { value: trimmed, wasCleaned: trimmed !== raw };
  }
  return normalizeLabel(raw);
}

/**
 * Parses, strictly validates headers, cleans formatting quirks, and deduplicates
 * a client-uploaded CSV string into simulator-ready `SKU[]` objects.
 */
export function parseAndCleanSkuCsv(rawCsv: string): CsvImportReport {
  const { rows: matrix, unclosedQuoteRow } = parseCsvMatrix(rawCsv);
  const fatalErrors: string[] = [];
  const rowWarnings: string[] = [];
  const replacedRows: string[] = [];
  const valueWarnings: string[] = [];
  const cleaningActions: string[] = [];

  if (matrix.length === 0 || matrix[0].every((c) => c.trim().length === 0)) {
    return {
      skus: [],
      fatalErrors: ['The uploaded CSV file is empty. Please upload a file with a header row and at least one SKU row.'],
      rowWarnings,
      replacedRows,
      valueWarnings,
      cleaningActions,
      totalRowsRead: 0,
    };
  }

  // An unclosed quote swallows every row after it, so stop instead of losing data
  if (unclosedQuoteRow !== null) {
    fatalErrors.push(
      `Row ${unclosedQuoteRow} opens a quotation mark (") that is never closed, so the rows after it cannot be read. Fix or remove that quotation mark and upload again.`
    );
    return {
      skus: [],
      fatalErrors,
      rowWarnings,
      replacedRows,
      valueWarnings,
      cleaningActions,
      totalRowsRead: 0,
    };
  }

  // One wide header cell containing ; or tabs means the file is not comma-separated
  const wrongSeparator =
    matrix[0].length === 1
      ? matrix[0][0].includes(';')
        ? 'semicolons'
        : matrix[0][0].includes('\t')
          ? 'tabs'
          : null
      : null;
  if (wrongSeparator) {
    fatalErrors.push(
      `This file is separated by ${wrongSeparator}, not commas. In Excel, use Save As and choose "CSV UTF-8 (Comma delimited)", then upload again.`
    );
    return {
      skus: [],
      fatalErrors,
      rowWarnings,
      replacedRows,
      valueWarnings,
      cleaningActions,
      totalRowsRead: 0,
    };
  }

  // Build header -> column index lookup
  const rawHeaders = matrix[0];
  const headerIndexMap = new Map<string, number>();
  let headerWhitespaceFixed = false;

  rawHeaders.forEach((rawHeader, idx) => {
    const normalized = normalizeHeader(rawHeader);
    if (rawHeader !== normalized && rawHeader.trim().length > 0) {
      headerWhitespaceFixed = true;
    }
    if (normalized && !headerIndexMap.has(normalized)) {
      headerIndexMap.set(normalized, idx);
    }
  });

  if (headerWhitespaceFixed) {
    cleaningActions.push('Normalized header casing and whitespace (e.g., trimmed spaces / lowercase snake_case).');
  }

  // Strict header contract check
  const missingHeaders = REQUIRED_CSV_HEADERS.filter((req) => !headerIndexMap.has(req));
  if (missingHeaders.length > 0) {
    fatalErrors.push(
      `Missing required column header${missingHeaders.length === 1 ? '' : 's'}: ${missingHeaders.join(', ')}. Download the CSV template to match the required schema. For the Excel report, open its Raw data tab before you save as CSV.`
    );
    return {
      skus: [],
      fatalErrors,
      rowWarnings,
      replacedRows,
      valueWarnings,
      cleaningActions,
      totalRowsRead: 0,
    };
  }

  const getCell = (row: string[], header: string): string => {
    const idx = headerIndexMap.get(header);
    return idx === undefined ? '' : (row[idx] ?? '');
  };

  // CSV files from older versions have ' before text such as "+Protein Bar"
  const getText = (row: string[], header: string): string =>
    getCell(row, header).trim().replace(/^'(?=[=+\-@])/, '');

  let blankRowsSkipped = 0;
  let numericCellsCleaned = 0;
  let labelsNormalized = 0;
  let defaultDiscountCount = 0;
  let totalRowsRead = 0;

  // Keyed by sku_id + retailer, so one SKU sold at several retailers keeps every row.
  // Only a repeat of the same pair is a duplicate, and then the latest row wins.
  const loadedByKey = new Map<string, { sku: SKU; rowNumber: number }>();
  // First spelling seen for each retailer, so "heb" and "HEB" stay one account
  const retailerSpelling = new Map<string, string>();

  for (let i = 1; i < matrix.length; i += 1) {
    const rawRow = matrix[i];
    const excelRowNumber = i + 1;

    // Skip blank trailing lines commonly left by Excel
    if (rawRow.every((cell) => cell.trim().length === 0)) {
      blankRowsSkipped += 1;
      continue;
    }

    totalRowsRead += 1;

    const id = getText(rawRow, 'sku_id');
    const name = getText(rawRow, 'sku_name').replace(/\s+/g, ' ');
    const catClean = normalizeLabel(getText(rawRow, 'category'));
    const retClean = normalizeRetailer(getText(rawRow, 'retailer'));
    const retailerLookup = retClean.value.toLowerCase();
    const retailer = retailerSpelling.get(retailerLookup) ?? retClean.value;

    if (catClean.wasCleaned) labelsNormalized += 1;
    if (retClean.wasCleaned) labelsNormalized += 1;

    if (!id || !name || !catClean.value || !retClean.value) {
      rowWarnings.push(
        `Row ${excelRowNumber} skipped: sku_id, sku_name, category, and retailer must all be non-empty.`
      );
      continue;
    }

    if (/^\d+(\.\d+)?E\+?\d+$/i.test(id)) {
      rowWarnings.push(
        `Row ${excelRowNumber} skipped: sku_id "${id}" was shortened by Excel, so the real code is lost. Format that column as Text in Excel, re-enter the codes, and export again.`
      );
      continue;
    }

    const basePriceParsed = parseCleanNumber(getCell(rawRow, 'base_price'));
    const unitCostParsed = parseCleanNumber(getCell(rawRow, 'unit_cost'));
    const unitsParsed = parseCleanNumber(getCell(rawRow, 'baseline_weekly_units'));
    const liftParsed = parseCleanNumber(getCell(rawRow, 'lift_multiplier'));

    if (basePriceParsed.wasCleaned) numericCellsCleaned += 1;
    if (unitCostParsed.wasCleaned) numericCellsCleaned += 1;
    if (unitsParsed.wasCleaned) numericCellsCleaned += 1;
    if (liftParsed.wasCleaned) numericCellsCleaned += 1;

    if (
      !Number.isFinite(basePriceParsed.value) ||
      basePriceParsed.value <= 0
    ) {
      rowWarnings.push(`Row ${excelRowNumber} (${id}) skipped: ${describeBadNumber('base_price', getCell(rawRow, 'base_price'), 'must be a number greater than 0')}`);
      continue;
    }

    if (!Number.isFinite(unitCostParsed.value) || unitCostParsed.value < 0) {
      rowWarnings.push(`Row ${excelRowNumber} (${id}) skipped: ${describeBadNumber('unit_cost', getCell(rawRow, 'unit_cost'), 'must be 0 or greater')}`);
      continue;
    }

    if (!Number.isFinite(unitsParsed.value) || unitsParsed.value < 0) {
      rowWarnings.push(
        `Row ${excelRowNumber} (${id}) skipped: ${describeBadNumber('baseline_weekly_units', getCell(rawRow, 'baseline_weekly_units'), 'must be 0 or greater')}`
      );
      continue;
    }

    if (!Number.isFinite(liftParsed.value) || liftParsed.value < 0) {
      rowWarnings.push(
        `Row ${excelRowNumber} (${id}) skipped: ${describeBadNumber('lift_multiplier', getCell(rawRow, 'lift_multiplier'), 'must be 0 or greater')}`
      );
      continue;
    }

    // Optional planned_discount_pct defaults to 15% when omitted or blank
    let promoDiscountPct = 15;
    const rawPlannedDiscount = getCell(rawRow, 'planned_discount_pct').trim();
    if (headerIndexMap.has('planned_discount_pct') && rawPlannedDiscount.length > 0) {
      const discParsed = parseCleanNumber(rawPlannedDiscount);
      if (discParsed.wasCleaned) numericCellsCleaned += 1;
      if (Number.isFinite(discParsed.value) && discParsed.value >= 0 && discParsed.value <= 100) {
        promoDiscountPct = discParsed.value;
        if (discParsed.value > 0 && discParsed.value < 1) {
          valueWarnings.push(
            `Row ${excelRowNumber} (${id}): planned_discount_pct is ${discParsed.value}%. If you meant ${Number((discParsed.value * 100).toFixed(2))}%, enter it as a whole number.`
          );
        }
      } else {
        valueWarnings.push(
          `Row ${excelRowNumber} (${id}): planned_discount_pct "${rawPlannedDiscount}" is not usable, so 15% was used.`
        );
      }
    } else {
      defaultDiscountCount += 1;
    }

    if (unitCostParsed.value >= basePriceParsed.value) {
      valueWarnings.push(
        `Row ${excelRowNumber} (${id}): unit_cost is equal to or above base_price, so this SKU loses money before any discount.`
      );
    }
    if (liftParsed.value > MAX_TYPICAL_LIFT) {
      valueWarnings.push(
        `Row ${excelRowNumber} (${id}): lift_multiplier is ${liftParsed.value}, which is unusually high. Typical values are about 1 to 5.`
      );
    }
    if (Math.round(unitsParsed.value) === 0) {
      valueWarnings.push(
        `Row ${excelRowNumber} (${id}): baseline_weekly_units is 0, so a promo shows no lift.`
      );
    }

    retailerSpelling.set(retailerLookup, retailer);

    const rowKey = skuRowKey({ id, retailer });
    const earlier = loadedByKey.get(rowKey);
    if (earlier) {
      replacedRows.push(
        `Row ${excelRowNumber} replaced row ${earlier.rowNumber}: ${id} at ${retailer}.`
      );
    }

    const sku: SKU = {
      id,
      name,
      category: catClean.value,
      retailer,
      basePrice: Number(basePriceParsed.value.toFixed(2)),
      unitCost: Number(unitCostParsed.value.toFixed(2)),
      baselineWeeklyUnits: Math.round(unitsParsed.value),
      promoDiscountPct,
      liftMultiplier: Number(liftParsed.value.toFixed(2)),
    };
    loadedByKey.set(rowKey, { sku, rowNumber: excelRowNumber });
  }

  if (blankRowsSkipped > 0) {
    cleaningActions.push(
      `Skipped ${blankRowsSkipped} blank row${blankRowsSkipped === 1 ? '' : 's'}.`
    );
  }
  if (numericCellsCleaned > 0) {
    cleaningActions.push(
      `Stripped currency/comma/%/x formatting from ${numericCellsCleaned} numeric cell${numericCellsCleaned === 1 ? '' : 's'}.`
    );
  }
  if (labelsNormalized > 0) {
    cleaningActions.push(
      `Standardized spacing/casing across ${labelsNormalized} category or retailer label${labelsNormalized === 1 ? '' : 's'}.`
    );
  }
  if (defaultDiscountCount > 0) {
    cleaningActions.push(
      `Defaulted missing planned_discount_pct to 15% on ${defaultDiscountCount} row${defaultDiscountCount === 1 ? '' : 's'}.`
    );
  }

  const skus = Array.from(loadedByKey.values(), (entry) => entry.sku);
  const shortCodes = new Set(skus.map((sku) => sku.id).filter((id) => /^\d{11}$/.test(id)));
  if (shortCodes.size > 0) {
    const [example] = shortCodes;
    valueWarnings.push(
      `${shortCodes.size} SKU ${shortCodes.size === 1 ? 'ID has' : 'IDs have'} 11 digits (such as ${example}). If these should be 12-digit UPCs, Excel dropped the zero at the start. Export the file from its source again, or format that column as Text and fix the codes.`
    );
  }
  if (skus.length === 0) {
    fatalErrors.push('No valid SKU rows remained after validation. Fix the flagged rows and try again.');
  }

  return {
    skus,
    fatalErrors,
    rowWarnings,
    replacedRows,
    valueWarnings,
    cleaningActions,
    totalRowsRead,
  };
}

/** Generates a ready-to-fill CSV template matching the strict upload schema */
export function buildCsvTemplate(): string {
  const headers = [...REQUIRED_CSV_HEADERS, ...OPTIONAL_CSV_HEADERS].join(',');
  const sampleRows = [
    'SKU-401,"Sparkling Citrus 12pk",Beverages,Walmart,6.99,2.85,3800,3.4,15',
    'SKU-402,"Sea Salt Almonds 16oz",Snacks,Target,8.49,3.90,2100,2.9,20',
    'SKU-403,"Honey Oat Granola 14oz",Breakfast,Kroger,5.79,2.45,1950,3.1,10',
  ];
  return `\uFEFF${[headers, ...sampleRows].join('\r\n')}`;
}
