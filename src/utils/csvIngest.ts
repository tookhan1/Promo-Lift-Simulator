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
 *       4. Report every fix and skipped row clearly before loading the data
 */

import { type SKU } from '../data/skus.ts';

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
  /** Human-readable log of automatic data-cleaning steps applied */
  cleaningActions: string[];
  /** Original non-empty data row count seen before skipping/deduplicating */
  totalRowsRead: number;
}

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (""),
 * CRLF/LF line endings, and commas inside quoted values.
 */
function parseCsvMatrix(rawText: string): string[][] {
  // Strip UTF-8 BOM often added by Microsoft Excel exports
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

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

    if (ch === '"') {
      inQuotes = true;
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

  return rows;
}

/** Normalizes column header names: trims whitespace and lowercases */
function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, '_');
}

/**
 * Cleans numeric strings copied from Excel (e.g., "$6.49", "4,200", "15%", "3.2x")
 * and returns both the parsed number and whether formatting symbols were stripped.
 */
function parseCleanNumber(raw: string): { value: number; wasCleaned: boolean } {
  const trimmed = raw.trim();
  const hasFormatting = /[$,%\s]|\bx$/i.test(trimmed);
  const cleaned = trimmed.replace(/[$,%\s]/g, '').replace(/x$/i, '');
  if (cleaned.length === 0) {
    return { value: Number.NaN, wasCleaned: false };
  }
  return { value: Number(cleaned), wasCleaned: hasFormatting };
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
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

  return { value: titleCased, wasCleaned: titleCased !== raw };
}

/**
 * Parses, strictly validates headers, cleans formatting quirks, and deduplicates
 * a client-uploaded CSV string into simulator-ready `SKU[]` objects.
 */
export function parseAndCleanSkuCsv(rawCsv: string): CsvImportReport {
  const matrix = parseCsvMatrix(rawCsv);
  const fatalErrors: string[] = [];
  const rowWarnings: string[] = [];
  const cleaningActions: string[] = [];

  if (matrix.length === 0 || matrix[0].every((c) => c.trim().length === 0)) {
    return {
      skus: [],
      fatalErrors: ['The uploaded CSV file is empty. Please upload a file with a header row and at least one SKU row.'],
      rowWarnings: [],
      cleaningActions: [],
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
      `Missing required column header${missingHeaders.length === 1 ? '' : 's'}: ${missingHeaders.join(', ')}. Download the CSV template to match the required schema.`
    );
    return {
      skus: [],
      fatalErrors,
      rowWarnings,
      cleaningActions,
      totalRowsRead: 0,
    };
  }

  const getCell = (row: string[], header: string): string => {
    const idx = headerIndexMap.get(header);
    return idx === undefined ? '' : (row[idx] ?? '');
  };

  let blankRowsSkipped = 0;
  let numericCellsCleaned = 0;
  let labelsNormalized = 0;
  let defaultDiscountCount = 0;
  let duplicateIdsReplaced = 0;
  let totalRowsRead = 0;

  // Use a Map keyed by uppercase SKU ID so duplicate IDs cleanly keep the latest row
  const skuById = new Map<string, SKU>();

  for (let i = 1; i < matrix.length; i += 1) {
    const rawRow = matrix[i];
    const excelRowNumber = i + 1;

    // Skip blank trailing lines commonly left by Excel
    if (rawRow.every((cell) => cell.trim().length === 0)) {
      blankRowsSkipped += 1;
      continue;
    }

    totalRowsRead += 1;

    const id = getCell(rawRow, 'sku_id').trim();
    const name = getCell(rawRow, 'sku_name').trim().replace(/\s+/g, ' ');
    const catClean = normalizeLabel(getCell(rawRow, 'category'));
    const retClean = normalizeLabel(getCell(rawRow, 'retailer'));

    if (catClean.wasCleaned) labelsNormalized += 1;
    if (retClean.wasCleaned) labelsNormalized += 1;

    if (!id || !name || !catClean.value || !retClean.value) {
      rowWarnings.push(
        `Row ${excelRowNumber} skipped: sku_id, sku_name, category, and retailer must all be non-empty.`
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
      rowWarnings.push(`Row ${excelRowNumber} (${id}) skipped: base_price must be a number greater than 0.`);
      continue;
    }

    if (!Number.isFinite(unitCostParsed.value) || unitCostParsed.value < 0) {
      rowWarnings.push(`Row ${excelRowNumber} (${id}) skipped: unit_cost must be 0 or greater.`);
      continue;
    }

    if (!Number.isFinite(unitsParsed.value) || unitsParsed.value < 0) {
      rowWarnings.push(
        `Row ${excelRowNumber} (${id}) skipped: baseline_weekly_units must be 0 or greater.`
      );
      continue;
    }

    if (!Number.isFinite(liftParsed.value) || liftParsed.value < 0) {
      rowWarnings.push(
        `Row ${excelRowNumber} (${id}) skipped: lift_multiplier must be 0 or greater.`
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
      } else {
        defaultDiscountCount += 1;
      }
    } else {
      defaultDiscountCount += 1;
    }

    const dedupeKey = id.toUpperCase();
    if (skuById.has(dedupeKey)) {
      duplicateIdsReplaced += 1;
    }

    skuById.set(dedupeKey, {
      id,
      name,
      category: catClean.value,
      retailer: retClean.value,
      basePrice: Number(basePriceParsed.value.toFixed(2)),
      unitCost: Number(unitCostParsed.value.toFixed(2)),
      baselineWeeklyUnits: Math.round(unitsParsed.value),
      promoDiscountPct,
      liftMultiplier: Number(liftParsed.value.toFixed(2)),
    });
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
  if (duplicateIdsReplaced > 0) {
    cleaningActions.push(
      `Deduplicated ${duplicateIdsReplaced} repeated sku_id row${duplicateIdsReplaced === 1 ? '' : 's'} (kept latest entry).`
    );
  }

  const skus = Array.from(skuById.values());
  if (skus.length === 0) {
    fatalErrors.push('No valid SKU rows remained after validation. Fix the flagged rows and try again.');
  }

  return {
    skus,
    fatalErrors,
    rowWarnings,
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
