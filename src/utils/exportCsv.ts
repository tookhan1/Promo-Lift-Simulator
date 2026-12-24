/**
 * ============================================================================
 * CSV EXPORT: src/utils/exportCsv.ts
 * ============================================================================
 * Excel / Python Analogy:
 *   - Like `df.to_csv()`: one header row, one row per SKU and retailer, nothing else.
 *     A PivotTable, Power BI or pandas can read it without skipping rows.
 *   - The first nine columns are the import columns, so the file can be loaded
 *     back into the simulator.
 *   - Totals, number formats and tabs are in the Excel report (exportWorkbook.ts).
 *     A CSV file cannot hold them.
 */

import { type SavedScenario } from './optimizer.ts';
import {
  formatDateStamp,
  getDiscountThresholds,
  roundLikeExcel,
  type SkuSimulationRow,
} from './promoMath.ts';

/** Quotes a cell when it holds a comma, quote or line break (RFC 4180) */
function quote(cell: string): string {
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

/**
 * Text cell. Excel runs any cell starting with = + - @ as a formula, so a name such as
 * "+Protein Bar" would show an error. A leading ' stops that. The importer removes it.
 */
function text(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

/** Dollars and cents without "$" or thousands commas, so every tool reads a number */
const money = (value: number) => roundLikeExcel(value, 2).toFixed(2);
const percent = (value: number) => roundLikeExcel(value, 2).toFixed(2);

function toCsv(rows: string[][]): string {
  // The invisible first character (BOM) tells Excel the file is UTF-8, so accents survive
  return `\uFEFF${rows.map((cells) => cells.map(quote).join(',')).join('\r\n')}`;
}

/** Splits one fixed cost across rows by everyday revenue. The cents always add up exactly */
function splitTradeSpend(rows: SkuSimulationRow[], tradeSpend: number): number[] {
  const totalCents = Math.round(tradeSpend * 100);
  const totalRevenue = rows.reduce((sum, row) => sum + row.baselineRevenue, 0);
  let shareSoFar = 0;
  let centsSoFar = 0;
  return rows.map((row) => {
    shareSoFar += totalRevenue > 0 ? row.baselineRevenue / totalRevenue : 1 / rows.length;
    const centsUpToHere = Math.round(totalCents * shareSoFar);
    const cents = centsUpToHere - centsSoFar;
    centsSoFar = centsUpToHere;
    return cents / 100;
  });
}

const SIMULATION_HEADERS = [
  // Import columns (see csvIngest.ts)
  'SKU ID',
  'SKU Name',
  'Category',
  'Retailer',
  'Base Price',
  'Unit Cost',
  'Baseline Weekly Units',
  'Lift Multiplier',
  'Planned Discount Pct',
  // Results
  'Promo Discount Pct',
  'Promo Price',
  'Unit Lift Pct',
  'Promo Units',
  'Incremental Units',
  'Baseline Revenue',
  'Promo Revenue',
  'Incremental Revenue',
  'Baseline Gross Profit',
  'Promo Gross Profit',
  'Incremental Gross Profit',
  'Price Discount Cost',
  'Trade Spend Share',
  'Net Incremental Profit',
  'Baseline Margin Pct',
  'Promo Margin Pct',
  'Break-even Discount Pct',
];

/** One row per SKU and retailer in view. Differences use the rounded cents, so rows tie out */
export function buildSimulationCsv(rows: SkuSimulationRow[], tradeSpend: number): string {
  const shares = splitTradeSpend(rows, tradeSpend);
  const cents = (value: number) => roundLikeExcel(value, 2);

  const lines = rows.map((row, idx) => {
    const incrementalGrossProfit =
      cents(row.promoGrossProfitBeforeSpend) - cents(row.baselineGrossProfit);
    const { breakEvenDiscountPct } = getDiscountThresholds(row);
    return [
      text(row.id),
      text(row.name),
      text(row.category),
      text(row.retailer),
      row.basePrice.toFixed(2),
      row.unitCost.toFixed(2),
      String(row.baselineWeeklyUnits),
      row.liftMultiplier.toFixed(2),
      String(row.promoDiscountPct),
      String(row.appliedDiscountPct),
      row.promoPrice.toFixed(4), // Four decimals, so units × price gives the exact revenue
      percent(row.liftPct * 100),
      String(row.promoUnits),
      String(row.incrementalUnits),
      money(row.baselineRevenue),
      money(row.promoRevenue),
      money(cents(row.promoRevenue) - cents(row.baselineRevenue)),
      money(row.baselineGrossProfit),
      money(row.promoGrossProfitBeforeSpend),
      money(incrementalGrossProfit),
      money(row.markdownCost),
      money(shares[idx]),
      money(incrementalGrossProfit - shares[idx]),
      percent(row.baseMarginPct),
      percent(row.promoMarginPctBeforeSpend),
      breakEvenDiscountPct === null ? '' : percent(breakEvenDiscountPct),
    ];
  });

  return toCsv([SIMULATION_HEADERS, ...lines]);
}

/** Saved scenarios side by side, one row each */
export function buildScenariosCsv(scenarios: SavedScenario[]): string {
  return toCsv([
    [
      'Scenario Name',
      'Mode',
      'Date',
      'Retailer Scope',
      'Discount',
      'Trade Spend (USD)',
      'SKUs',
      'Incremental Units',
      'Promo Revenue (USD)',
      'Promo Margin %',
      'Net Incremental Profit (USD)',
      'ROI on Total Promo Cost %',
      'ROI on Fixed Spend Only %',
    ],
    ...scenarios.map((sc) => [
      text(sc.name),
      sc.mode,
      sc.createdAt,
      text(sc.retailerLabel),
      sc.discountLabel,
      money(sc.tradeSpend),
      String(sc.skuCount),
      String(sc.incrementalUnits),
      money(sc.promoRevenue),
      percent(sc.promoMarginPct),
      money(sc.netIncrementalProfit),
      sc.totalRoiPct == null ? 'N/A' : percent(sc.totalRoiPct),
      sc.roiPct === null ? 'N/A' : percent(sc.roiPct),
    ]),
  ]);
}

/** Example: CPG Promo Simulator 2026-12-20.csv */
export function buildExportCsvFilename(date: Date = new Date()): string {
  return `CPG Promo Simulator ${formatDateStamp(date)}.csv`;
}

/** Saves a file from the browser. Nothing is sent to a server */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Some browsers read the file a moment later, so do not take it away at once
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
}
