/**
 * ============================================================================
 * CALCULATION ENGINE: src/utils/promoMath.ts
 * ============================================================================
 * Excel / Python Analogy:
 *   - These are pure functions — just like Excel formula columns or a Python
 *     module of helper functions that transform a DataFrame without mutating it.
 *   - Keeping business math separate from React UI components makes formulas
 *     easy to audit, test, and reuse on a Node.js backend later.
 */

import { type Retailer, type SKU } from '../data/skus.ts';

/** Calculated row-level outputs for a single SKU (like formula columns in Excel) */
export interface SkuSimulationRow extends SKU {
  appliedDiscountPct: number;
  promoPrice: number;
  liftPct: number; // e.g., 0.54 means +54% unit lift
  promoUnits: number;
  incrementalUnits: number;
  baselineRevenue: number;
  promoRevenue: number;
  revenueLift: number;
  baselineGrossProfit: number;
  promoGrossProfitBeforeSpend: number;
  baseMarginPct: number; // 0..100
  promoMarginPctBeforeSpend: number; // 0..100
}

/** Portfolio-level KPI totals (like Excel SUM / KPI summary cells) */
export interface PortfolioSummary {
  skuCount: number;
  baselineUnits: number;
  promoUnits: number;
  incrementalUnits: number;
  unitLiftPct: number;
  baselineRevenue: number;
  promoRevenue: number;
  revenueDelta: number;
  baselineGrossProfit: number;
  promoGrossProfitBeforeSpend: number;
  tradeSpend: number;
  promoGrossProfitAfterSpend: number;
  incrementalGrossProfitBeforeSpend: number;
  netIncrementalProfit: number;
  baselineMarginPct: number;
  promoMarginPct: number; // Net of trade spend
  /** ROI on fixed trade spend only. null when tradeSpend === 0 (avoids #DIV/0!) */
  roiPct: number | null;
  /** Price-cut cost: promo units × (base price − promo price). Already inside gross profit. */
  markdownCost: number;
  /** Markdown cost + fixed trade spend */
  totalPromoInvestment: number;
  /** ROI on the full promo cost. null when nothing was invested */
  totalRoiPct: number | null;
}

/** Aggregated revenue by retailer (like Excel PIVOT TABLE or pandas groupby) */
export interface RetailerComparison {
  retailer: Retailer;
  skuCount: number;
  baselineRevenue: number;
  promoRevenue: number;
  revenueLift: number;
  incrementalUnits: number;
}

/**
 * Row-level formula: calculates promo price, lift, units, revenue, and margin
 * for one SKU given the active Promo Discount % slider value.
 */
export function calculateSkuRow(sku: SKU, appliedDiscountPct: number): SkuSimulationRow {
  const discountRatio = appliedDiscountPct / 100;

  // Excel: = BasePrice * (1 - DiscountPct)
  const promoPrice = sku.basePrice * (1 - discountRatio);

  // Excel: = DiscountPct * LiftMultiplier (0% discount always yields 0% lift)
  const liftPct = discountRatio * sku.liftMultiplier;

  // Excel: = ROUND(BaselineUnits * (1 + LiftPct), 0)
  const promoUnits = Math.round(sku.baselineWeeklyUnits * (1 + liftPct));
  const incrementalUnits = promoUnits - sku.baselineWeeklyUnits;

  // Revenue formulas
  const baselineRevenue = sku.baselineWeeklyUnits * sku.basePrice;
  const promoRevenue = promoUnits * promoPrice;
  const revenueLift = promoRevenue - baselineRevenue;

  // Gross profit formulas (before fixed trade spend like endcap/display fees)
  const baselineGrossProfit = sku.baselineWeeklyUnits * (sku.basePrice - sku.unitCost);
  const promoGrossProfitBeforeSpend = promoUnits * (promoPrice - sku.unitCost);

  // Gross margin % (safe division guards against 0 revenue)
  const baseMarginPct =
    baselineRevenue > 0 ? (baselineGrossProfit / baselineRevenue) * 100 : 0;
  const promoMarginPctBeforeSpend =
    promoRevenue > 0 ? (promoGrossProfitBeforeSpend / promoRevenue) * 100 : 0;

  return {
    ...sku,
    appliedDiscountPct,
    promoPrice,
    liftPct,
    promoUnits,
    incrementalUnits,
    baselineRevenue,
    promoRevenue,
    revenueLift,
    baselineGrossProfit,
    promoGrossProfitBeforeSpend,
    baseMarginPct,
    promoMarginPctBeforeSpend,
  };
}

/**
 * Calculates KPI summary cards across the currently filtered set of SKUs.
 * Excel equivalent: SUM() across rows + applying fixed Trade Spend cell.
 */
export function summarizePortfolio(
  rows: SkuSimulationRow[],
  tradeSpend: number
): PortfolioSummary {
  const baselineUnits = rows.reduce((sum, r) => sum + r.baselineWeeklyUnits, 0);
  const promoUnits = rows.reduce((sum, r) => sum + r.promoUnits, 0);
  const incrementalUnits = promoUnits - baselineUnits;
  const unitLiftPct = baselineUnits > 0 ? (incrementalUnits / baselineUnits) * 100 : 0;

  const baselineRevenue = rows.reduce((sum, r) => sum + r.baselineRevenue, 0);
  const promoRevenue = rows.reduce((sum, r) => sum + r.promoRevenue, 0);
  const revenueDelta = promoRevenue - baselineRevenue;

  const baselineGrossProfit = rows.reduce((sum, r) => sum + r.baselineGrossProfit, 0);
  const promoGrossProfitBeforeSpend = rows.reduce(
    (sum, r) => sum + r.promoGrossProfitBeforeSpend,
    0
  );

  // Subtract fixed trade spend (slotting, feature ad, display fees)
  const promoGrossProfitAfterSpend = promoGrossProfitBeforeSpend - tradeSpend;
  const incrementalGrossProfitBeforeSpend =
    promoGrossProfitBeforeSpend - baselineGrossProfit;
  const netIncrementalProfit = incrementalGrossProfitBeforeSpend - tradeSpend;

  const baselineMarginPct =
    baselineRevenue > 0 ? (baselineGrossProfit / baselineRevenue) * 100 : 0;
  const promoMarginPct =
    promoRevenue > 0 ? (promoGrossProfitAfterSpend / promoRevenue) * 100 : 0;

  // Guard against division by zero when Trade Spend = $0
  const roiPct = tradeSpend > 0 ? (netIncrementalProfit / tradeSpend) * 100 : null;

  // The price cut is also money invested in the promo. It is NOT subtracted from
  // profit again here: promo revenue already uses the lower promo price.
  const markdownCost = rows.reduce(
    (sum, r) => sum + r.promoUnits * (r.basePrice - r.promoPrice),
    0
  );
  const totalPromoInvestment = markdownCost + tradeSpend;
  const totalRoiPct =
    totalPromoInvestment > 0 ? (netIncrementalProfit / totalPromoInvestment) * 100 : null;

  return {
    skuCount: rows.length,
    baselineUnits,
    promoUnits,
    incrementalUnits,
    unitLiftPct,
    baselineRevenue,
    promoRevenue,
    revenueDelta,
    baselineGrossProfit,
    promoGrossProfitBeforeSpend,
    tradeSpend,
    promoGrossProfitAfterSpend,
    incrementalGrossProfitBeforeSpend,
    netIncrementalProfit,
    baselineMarginPct,
    promoMarginPct,
    roiPct,
    markdownCost,
    totalPromoInvestment,
    totalRoiPct,
  };
}

/**
 * Python / pandas analogy:
 *   df.groupby("retailer")[["baselineRevenue", "promoRevenue"]].sum()
 */
export function groupByRetailer(
  rows: SkuSimulationRow[],
  orderedRetailers: readonly Retailer[]
): RetailerComparison[] {
  return orderedRetailers.map((retailer) => {
    const subset = rows.filter((row) => row.retailer === retailer);
    const baselineRevenue = subset.reduce((sum, r) => sum + r.baselineRevenue, 0);
    const promoRevenue = subset.reduce((sum, r) => sum + r.promoRevenue, 0);
    const incrementalUnits = subset.reduce((sum, r) => sum + r.incrementalUnits, 0);

    return {
      retailer,
      skuCount: subset.length,
      baselineRevenue,
      promoRevenue,
      revenueLift: promoRevenue - baselineRevenue,
      incrementalUnits,
    };
  });
}

/* ---------------------------------------------------------------------------
 * Formatting Helpers (equivalent to Excel Number Formats like "$#,##0")
 * --------------------------------------------------------------------------- */

export function formatCurrency(value: number, showDecimals = false): string {
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return formatter.format(value);
}

export function formatSignedCurrency(value: number): string {
  const formatted = formatCurrency(Math.abs(value));
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(
    Math.round(value)
  );
}

export function formatSignedInteger(value: number): string {
  const absFormatted = formatInteger(Math.abs(value));
  if (value > 0) return `+${absFormatted}`;
  if (value < 0) return `-${absFormatted}`;
  return absFormatted;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatSignedPercent(value: number, decimals = 1): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}

/* ---------------------------------------------------------------------------
 * CSV Export Helpers (equivalent to pandas `df.to_csv()` for Excel)
 * --------------------------------------------------------------------------- */

/**
 * Escapes a cell for RFC 4180 CSV format so commas, quotes, or newlines
 * inside text fields (like SKU names) never shift columns in Excel.
 */
function escapeCsvValue(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsvLine(cells: Array<string | number>): string {
  return cells.map(escapeCsvValue).join(',');
}

export interface CsvExportOptions {
  rows: SkuSimulationRow[];
  summary: PortfolioSummary;
  retailerLabel: string;
  discountPct: number;
  tradeSpend: number;
}

/**
 * Builds an Excel-friendly CSV string containing:
 *   1. Active simulation inputs and KPI summary (top block)
 *   2. Filtered SKU table with raw numeric values so Excel formulas work immediately
 *   3. A Totals / Weighted Avg footer row matching the on-screen table
 */
export function buildSimulationCsv({
  rows,
  summary,
  retailerLabel,
  discountPct,
  tradeSpend,
}: CsvExportOptions): string {
  const exportedAt = new Date().toISOString().slice(0, 10);

  const lines: string[] = [
    // --- Block 1: Simulation Summary ---
    toCsvLine(['CPG Promo Lift & Margin Simulator Export']),
    toCsvLine(['Metric', 'Value', 'Unit / Notes']),
    toCsvLine(['Export Date', exportedAt, 'YYYY-MM-DD']),
    toCsvLine(['Retailer Filter', retailerLabel, `${summary.skuCount} SKUs included`]),
    toCsvLine(['Promo Discount %', discountPct, '%']),
    toCsvLine(['Fixed Trade Spend', tradeSpend.toFixed(2), 'USD']),
    toCsvLine(['Baseline Weekly Units', summary.baselineUnits, 'units']),
    toCsvLine(['Promo Weekly Units', summary.promoUnits, 'units']),
    toCsvLine(['Incremental Units', summary.incrementalUnits, 'units']),
    toCsvLine(['Unit Lift %', summary.unitLiftPct.toFixed(2), '%']),
    toCsvLine(['Baseline Gross Revenue', summary.baselineRevenue.toFixed(2), 'USD']),
    toCsvLine(['Promo Gross Revenue', summary.promoRevenue.toFixed(2), 'USD']),
    toCsvLine(['Revenue Delta', summary.revenueDelta.toFixed(2), 'USD']),
    toCsvLine(['Baseline Gross Profit', summary.baselineGrossProfit.toFixed(2), 'USD']),
    toCsvLine([
      'Incremental Gross Profit (Before Spend)',
      summary.incrementalGrossProfitBeforeSpend.toFixed(2),
      'USD',
    ]),
    toCsvLine([
      'Promo Gross Profit (After Spend)',
      summary.promoGrossProfitAfterSpend.toFixed(2),
      'USD',
    ]),
    toCsvLine(['Net Incremental Profit', summary.netIncrementalProfit.toFixed(2), 'USD']),
    toCsvLine(['Baseline Margin %', summary.baselineMarginPct.toFixed(2), '%']),
    toCsvLine(['Promo Margin % (Net of Spend)', summary.promoMarginPct.toFixed(2), '%']),
    toCsvLine(['Markdown Cost', summary.markdownCost.toFixed(2), 'USD (already in gross profit)']),
    toCsvLine([
      'Total Promo Cost',
      summary.totalPromoInvestment.toFixed(2),
      'USD (markdown + fixed trade spend)',
    ]),
    toCsvLine([
      'ROI on Total Promo Cost %',
      summary.totalRoiPct === null ? 'N/A' : summary.totalRoiPct.toFixed(2),
      summary.totalRoiPct === null ? 'No promo cost' : '%',
    ]),
    toCsvLine([
      'ROI on Fixed Spend Only %',
      summary.roiPct === null ? 'N/A' : summary.roiPct.toFixed(2),
      summary.roiPct === null ? 'No trade spend entered' : '%',
    ]),
    '', // Blank row separates summary block from the SKU table

    // --- Block 2: SKU Breakdown Table ---
    toCsvLine([
      'SKU ID',
      'SKU Name',
      'Category',
      'Retailer',
      'Base Price (USD)',
      'Applied Discount %',
      'Planned Discount %',
      'Promo Price (USD)',
      'Unit Cost (USD)',
      'Lift Multiplier',
      'Unit Lift %',
      'Baseline Weekly Units',
      'Promo Units',
      'Incremental Units',
      'Baseline Revenue (USD)',
      'Promo Revenue (USD)',
      'Revenue Lift (USD)',
      'Baseline Gross Profit (USD)',
      'Promo Gross Profit Before Spend (USD)',
      'Base Margin %',
      'Promo Margin % Before Spend',
    ]),
  ];

  // Row-by-row numeric values (no "$" symbols so Excel treats them as numbers)
  for (const row of rows) {
    lines.push(
      toCsvLine([
        row.id,
        row.name,
        row.category,
        row.retailer,
        row.basePrice.toFixed(2),
        row.appliedDiscountPct,
        row.promoDiscountPct,
        row.promoPrice.toFixed(2),
        row.unitCost.toFixed(2),
        row.liftMultiplier.toFixed(2),
        (row.liftPct * 100).toFixed(2),
        row.baselineWeeklyUnits,
        row.promoUnits,
        row.incrementalUnits,
        row.baselineRevenue.toFixed(2),
        row.promoRevenue.toFixed(2),
        row.revenueLift.toFixed(2),
        row.baselineGrossProfit.toFixed(2),
        row.promoGrossProfitBeforeSpend.toFixed(2),
        row.baseMarginPct.toFixed(2),
        row.promoMarginPctBeforeSpend.toFixed(2),
      ])
    );
  }

  // Footer totals row (matches SkuTable totals before portfolio trade spend)
  const promoMarginBeforeSpendPct =
    summary.promoRevenue > 0
      ? (summary.promoGrossProfitBeforeSpend / summary.promoRevenue) * 100
      : 0;

  lines.push(
    toCsvLine([
      'TOTAL',
      'Total / Weighted Avg',
      '',
      retailerLabel,
      '',
      discountPct,
      '',
      '',
      '',
      '',
      summary.unitLiftPct.toFixed(2),
      summary.baselineUnits,
      summary.promoUnits,
      summary.incrementalUnits,
      summary.baselineRevenue.toFixed(2),
      summary.promoRevenue.toFixed(2),
      summary.revenueDelta.toFixed(2),
      summary.baselineGrossProfit.toFixed(2),
      summary.promoGrossProfitBeforeSpend.toFixed(2),
      summary.baselineMarginPct.toFixed(2),
      promoMarginBeforeSpendPct.toFixed(2),
    ])
  );

  // Prefix UTF-8 BOM + CRLF line endings for reliable Excel opening on Windows/Mac
  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Triggers a client-side file download with zero backend calls.
 * Equivalent to writing a temp file locally from the browser.
 */
export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Builds a clean, standardized, client-friendly CSV filename with Title Case
 * words and the local export date in ISO format (YYYY-MM-DD) for easy sorting.
 * Example:
 *   CPG_Promo_Simulator_All_Retailers_15Pct_Discount_3000_Trade_Spend_2026-12-20.csv
 */
export function buildExportCsvFilename(
  retailerLabel: string,
  discountPct: number,
  tradeSpend: number,
  date: Date = new Date()
): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const dateStamp = `${year}-${month}-${day}`;

  // Title-case each word and strip characters that cause issues in file systems / URLs
  const cleanRetailer = retailerLabel
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('_')
    .replace(/[^A-Za-z0-9_]/g, '');

  const spendLabel = Math.round(tradeSpend);

  return `CPG_Promo_Simulator_${cleanRetailer || 'All_Retailers'}_${discountPct}Pct_Discount_${spendLabel}_Trade_Spend_${dateStamp}.csv`;
}

/* ---------------------------------------------------------------------------
 * Sensitivity Curve Helper (Excel "What-If Analysis → 1-Variable Data Table")
 * --------------------------------------------------------------------------- */

export interface DiscountThresholds {
  /** Discount where promo price equals unit cost (0% unit margin) */
  zeroMarginDiscountPct: number;
  /**
   * Deepest discount that still earns at least the no-promo gross profit, before
   * fixed trade spend. null when every discount earns less than no promo.
   */
  breakEvenDiscountPct: number | null;
}

/**
 * Break-even comes from solving, for discount d (as a ratio):
 *   Base × (1 + d × Lift) × (Price × (1 − d) − Cost) = Base × (Price − Cost)
 * which simplifies to d = (Price − Cost) ÷ Price − 1 ÷ Lift.
 */
export function getDiscountThresholds(
  sku: Pick<SKU, 'basePrice' | 'unitCost' | 'liftMultiplier'>
): DiscountThresholds {
  const zeroMarginDiscountPct =
    sku.basePrice > 0 ? ((sku.basePrice - sku.unitCost) / sku.basePrice) * 100 : 0;
  const breakEven =
    sku.liftMultiplier > 0 ? zeroMarginDiscountPct - 100 / sku.liftMultiplier : 0;
  return {
    zeroMarginDiscountPct,
    breakEvenDiscountPct: breakEven > 0 ? breakEven : null,
  };
}

export interface SensitivityPoint {
  discountPct: number;
  promoPrice: number;
  promoUnits: number;
  promoRevenue: number;
  grossProfit: number;
  marginPct: number;
}

/**
 * Evaluates a single SKU across discount depths from 0% to 40% in `stepPct`
 * increments using the exact same `calculateSkuRow` formula as the main table.
 */
export function buildSkuSensitivityCurve(
  sku: SKU,
  stepPct = 2,
  maxPct = 40
): SensitivityPoint[] {
  const points: SensitivityPoint[] = [];
  for (let d = 0; d <= maxPct; d += stepPct) {
    const row = calculateSkuRow(sku, d);
    points.push({
      discountPct: d,
      promoPrice: row.promoPrice,
      promoUnits: row.promoUnits,
      promoRevenue: row.promoRevenue,
      grossProfit: row.promoGrossProfitBeforeSpend,
      marginPct: row.promoMarginPctBeforeSpend,
    });
  }
  return points;
}

/* ---------------------------------------------------------------------------
 * Whole-view profit curve + plain-English verdict
 * --------------------------------------------------------------------------- */

export interface NetProfitPoint {
  discountPct: number;
  netIncrementalProfit: number;
}

/** Net incremental profit for the SKUs in view at every discount from 0% to `maxPct` */
export function buildNetProfitCurve(
  skus: SKU[],
  tradeSpend: number,
  maxPct = 40
): NetProfitPoint[] {
  return Array.from({ length: maxPct + 1 }, (_, discountPct) => ({
    discountPct,
    netIncrementalProfit: summarizePortfolio(
      skus.map((sku) => calculateSkuRow(sku, discountPct)),
      tradeSpend
    ).netIncrementalProfit,
  }));
}

export interface ProfitableRange {
  fromPct: number;
  toPct: number;
  best: NetProfitPoint;
}

/** Discounts that beat running no promo. null when none of them do */
export function findProfitableRange(curve: NetProfitPoint[]): ProfitableRange | null {
  const winners = curve.filter((point) => point.netIncrementalProfit > 0);
  if (winners.length === 0) return null;
  return {
    fromPct: winners[0].discountPct,
    toPct: winners[winners.length - 1].discountPct,
    best: winners.reduce((a, b) => (b.netIncrementalProfit > a.netIncrementalProfit ? b : a)),
  };
}

/** One sentence that answers "is this promo worth running?" */
export function buildVerdict(summary: PortfolioSummary, discountPct: number): string {
  if (discountPct === 0 && summary.tradeSpend === 0) {
    return 'No promo is running. Raise the discount to test one.';
  }
  const promo = `${discountPct}% off`;
  const net = Math.round(summary.netIncrementalProfit);
  if (net === 0) return `${promo} earns the same as no promo`;
  return `${promo} earns ${formatCurrency(Math.abs(net))} ${net > 0 ? 'more' : 'less'} a week than no promo`;
}
