/**
 * ============================================================================
 * EXCEL REPORT: src/utils/exportWorkbook.ts
 * ============================================================================
 * The numbers behind the screen and the PowerPoint deck, as a workbook with live
 * formulas. Change the discount or trade spend on the Summary tab and it recalculates.
 *
 *   Summary         inputs, two charts, weekly result, return, control totals
 *   Raw data        one row per SKU and retailer. The other tabs calculate from it
 *   Retailers       the same figures by retailer
 *   Discount curve  net incremental profit at every discount from 0% to 40%
 *   Optimizer       best discount per SKU within the limits (values at export)
 *   Scenarios       quick, current, optimized and saved scenarios (values at export)
 *   Notes           what each figure means
 *
 * Every formula cell also stores the app's own result, so the file shows numbers in
 * Protected View and in previews, where nothing is calculated.
 */

import { type SKU } from '../data/skus.ts';
import { downloadBlob } from './download.ts';
import {
  buildScenarioBenchmarks,
  type OptimizationConstraints,
  runMultiSkuOptimization,
  type SavedScenario,
  SET_BY_LABELS,
} from './optimizer.ts';
import {
  buildVerdict,
  calculateSkuRow,
  formatCurrency,
  formatDateStamp,
  getDiscountThresholds,
  type PortfolioSummary,
  type SkuSimulationRow,
  summarizePortfolio,
} from './promoMath.ts';
import { buildXlsx, type Cell, type CellStyle, columnLetter, type Sheet } from './xlsx.ts';
import { type Chart, type ChartCells } from './xlsxCharts.ts';

export interface ReportOptions {
  /** SKU rows in view, at the current discount */
  rows: SkuSimulationRow[];
  /** The same SKUs before the simulation, for the curve, optimizer and scenarios */
  filteredSkus: SKU[];
  summary: PortfolioSummary;
  retailerLabel: string;
  discountPct: number;
  tradeSpend: number;
  constraints: OptimizationConstraints;
  savedScenarios: SavedScenario[];
  /** Null when using built-in synthetic sample data */
  customDataSource: string | null;
}

/* ---------------------------------------------------------------------------
 * Styles
 * --------------------------------------------------------------------------- */

/** The page's light mode: dark green headers, grey-green small text */
const BRAND = '12382F';
const MUTED = '52686A';
const HEADER: CellStyle = { bold: true, color: 'FFFFFF', fill: BRAND, wrap: true };
const BODY: CellStyle = { lineBelow: 'E2E8F0' };
/** Blue text marks a typed-in number, black a formula: the usual finance convention */
const INPUT: CellStyle = { ...BODY, color: '1D4ED8' };
const NOTE: CellStyle = { italic: true, color: MUTED };

/** Chart colors of the page in light mode: green for the promo, grey for no promo, tag yellow for the choice */
const CHART_PROMO = BRAND;
const CHART_NO_PROMO = 'A3B5B2';
const CHART_CHOSEN = 'FFD21A';

const USD = '$#,##0;-$#,##0';
const USD_CENTS = '$#,##0.00';
const USD_CHANGE = '+$#,##0;-$#,##0;$0';
const UNITS = '#,##0';
const UNITS_CHANGE = '+#,##0;-#,##0;0';
const PCT = '0%';
const PCT_1 = '0.0%';
const PCT_CHANGE = '+0.0%;-0.0%;0.0%';
const TEXT = '@';

/* ---------------------------------------------------------------------------
 * Tabs that are one Excel table: a header row, then one row per item
 * --------------------------------------------------------------------------- */

interface ReportColumn<T> {
  name: string;
  width: number;
  /** Excel number format. Left out for text columns */
  format?: string;
  style?: CellStyle;
  value: (item: T) => string | number | null;
  /** The same Excel formula in every row, without the "=" */
  formula?: string;
  /** Green above zero, red below zero */
  signed?: boolean;
}

function tableSheet<T>(
  name: string,
  tableName: string,
  columns: ReportColumn<T>[],
  items: T[],
  freezeColumns = 1,
): Sheet {
  const isNumber = (column?: ReportColumn<T>) => Boolean(column?.format && column.format !== TEXT);
  /** Numbers right, text left, with a little room when text follows a number */
  const placement = (column: ReportColumn<T>, i: number): CellStyle =>
    isNumber(column)
      ? { align: 'right' }
      : { align: 'left', indent: isNumber(columns[i - 1]) ? 1 : undefined };
  return {
    name,
    widths: columns.map((column) => column.width),
    table: {
      name: tableName,
      columns: columns.map((column) => ({ name: column.name, formula: column.formula })),
    },
    freezeColumns,
    hideGridLines: true,
    rowHeights: { 1: 34 },
    signColors: columns.flatMap((column, i) =>
      column.signed ? [`${columnLetter(i)}2:${columnLetter(i)}${items.length + 1}`] : [],
    ),
    rows: [
      columns.map((column, i) => ({
        value: column.name,
        style: { ...HEADER, ...placement(column, i) },
      })),
      ...items.map((item) =>
        columns.map((column, i) => ({
          value: column.value(item),
          formula: column.formula,
          style: { ...BODY, ...column.style, format: column.format, ...placement(column, i) },
        })),
      ),
    ],
  };
}

/** Column of the raw data table: every row, or only the row the formula is in */
const allSkus = (column: string) => `RawData[${column}]`;
const thisSku = (column: string) => `RawData[[#This Row],[${column}]]`;

/** Plain numbers, without $ , or %, so the tab can be saved as a CSV that any tool reads */
const PLAIN = 'General';
const PLAIN_UNITS = '0';
const PLAIN_CENTS = '0.00';

/**
 * One row per SKU and retailer, and the source of every other calculated tab.
 * The first nine columns are the import columns (csvIngest.ts), so the tab can be saved as
 * a CSV and loaded back into the simulator. Keep these names and plain formats:
 * tests/rawData.test.ts checks them.
 */
function rawDataSheet({ rows, summary, tradeSpend }: ReportOptions): Sheet {
  const spendShare = (row: SkuSimulationRow) =>
    summary.baselineRevenue > 0
      ? (tradeSpend * row.baselineRevenue) / summary.baselineRevenue
      : tradeSpend / rows.length;
  const grossProfitChange = (row: SkuSimulationRow) =>
    row.promoGrossProfitBeforeSpend - row.baselineGrossProfit;
  const breakEven = `(${thisSku('Base Price')}-${thisSku('Unit Cost')})/${thisSku('Base Price')}-1/${thisSku('Lift Multiplier')}`;

  const columns: ReportColumn<SkuSimulationRow>[] = [
    // Import columns
    { name: 'SKU ID', width: 15, format: TEXT, value: (r) => r.id },
    { name: 'SKU Name', width: 30, value: (r) => r.name },
    { name: 'Category', width: 13, value: (r) => r.category },
    { name: 'Retailer', width: 13, value: (r) => r.retailer },
    {
      name: 'Base Price',
      width: 10,
      format: PLAIN_CENTS,
      style: INPUT,
      value: (r) => r.basePrice,
    },
    { name: 'Unit Cost', width: 10, format: PLAIN_CENTS, style: INPUT, value: (r) => r.unitCost },
    {
      name: 'Baseline Weekly Units',
      width: 12,
      format: PLAIN_UNITS,
      style: INPUT,
      value: (r) => r.baselineWeeklyUnits,
    },
    {
      name: 'Lift Multiplier',
      width: 10,
      format: PLAIN_CENTS,
      style: INPUT,
      value: (r) => r.liftMultiplier,
    },
    {
      name: 'Planned Discount Pct',
      width: 12,
      format: PLAIN,
      style: INPUT,
      value: (r) => r.promoDiscountPct,
    },
    // Results
    {
      name: 'Promo Discount Pct',
      width: 12,
      format: PLAIN,
      value: (r) => r.appliedDiscountPct,
      formula: 'ROUND(Promo_Discount*100,2)',
    },
    {
      name: 'Promo Price',
      width: 10,
      format: '0.0000', // Four decimals, so units × price gives the exact revenue
      value: (r) => r.promoPrice,
      formula: `${thisSku('Base Price')}*(1-Promo_Discount)`,
    },
    {
      name: 'Unit Lift Pct',
      width: 9,
      format: PLAIN_CENTS,
      value: (r) => r.liftPct * 100,
      formula: `Promo_Discount*${thisSku('Lift Multiplier')}*100`,
    },
    {
      name: 'Promo Units',
      width: 10,
      format: PLAIN_UNITS,
      value: (r) => r.promoUnits,
      formula: `ROUND(${thisSku('Baseline Weekly Units')}*(1+Promo_Discount*${thisSku('Lift Multiplier')}),0)`,
    },
    {
      name: 'Incremental Units',
      width: 12,
      format: PLAIN_UNITS,
      value: (r) => r.incrementalUnits,
      formula: `${thisSku('Promo Units')}-${thisSku('Baseline Weekly Units')}`,
    },
    {
      name: 'Baseline Revenue',
      width: 12,
      format: PLAIN_CENTS,
      value: (r) => r.baselineRevenue,
      formula: `${thisSku('Baseline Weekly Units')}*${thisSku('Base Price')}`,
    },
    {
      name: 'Promo Revenue',
      width: 12,
      format: PLAIN_CENTS,
      value: (r) => r.promoRevenue,
      formula: `${thisSku('Promo Units')}*${thisSku('Promo Price')}`,
    },
    {
      name: 'Incremental Revenue',
      width: 12,
      format: PLAIN_CENTS,
      signed: true,
      value: (r) => r.revenueLift,
      formula: `${thisSku('Promo Revenue')}-${thisSku('Baseline Revenue')}`,
    },
    {
      name: 'Baseline Gross Profit',
      width: 13,
      format: PLAIN_CENTS,
      value: (r) => r.baselineGrossProfit,
      formula: `${thisSku('Baseline Weekly Units')}*(${thisSku('Base Price')}-${thisSku('Unit Cost')})`,
    },
    {
      name: 'Promo Gross Profit',
      width: 13,
      format: PLAIN_CENTS,
      value: (r) => r.promoGrossProfitBeforeSpend,
      formula: `${thisSku('Promo Units')}*(${thisSku('Promo Price')}-${thisSku('Unit Cost')})`,
    },
    {
      name: 'Incremental Gross Profit',
      width: 13,
      format: PLAIN_CENTS,
      signed: true,
      value: grossProfitChange,
      formula: `${thisSku('Promo Gross Profit')}-${thisSku('Baseline Gross Profit')}`,
    },
    {
      name: 'Price Discount Cost',
      width: 13,
      format: PLAIN_CENTS,
      value: (r) => r.markdownCost,
      formula: `${thisSku('Promo Units')}*(${thisSku('Base Price')}-${thisSku('Promo Price')})`,
    },
    {
      name: 'Trade Spend Share',
      width: 12,
      format: PLAIN_CENTS,
      value: spendShare,
      formula: `IF(SUM(${allSkus('Baseline Revenue')})=0,Trade_Spend/ROWS(${allSkus('SKU ID')}),Trade_Spend*${thisSku('Baseline Revenue')}/SUM(${allSkus('Baseline Revenue')}))`,
    },
    {
      name: 'Net Incremental Profit',
      width: 18,
      format: PLAIN_CENTS,
      signed: true,
      value: (r) => grossProfitChange(r) - spendShare(r),
      formula: `${thisSku('Incremental Gross Profit')}-${thisSku('Trade Spend Share')}`,
    },
    {
      name: 'Baseline Margin Pct',
      width: 11,
      format: PLAIN_CENTS,
      value: (r) => r.baseMarginPct,
      formula: `IF(${thisSku('Baseline Revenue')}=0,0,${thisSku('Baseline Gross Profit')}/${thisSku('Baseline Revenue')}*100)`,
    },
    {
      name: 'Promo Margin Pct',
      width: 11,
      format: PLAIN_CENTS,
      value: (r) => r.promoMarginPctBeforeSpend,
      formula: `IF(${thisSku('Promo Revenue')}=0,0,${thisSku('Promo Gross Profit')}/${thisSku('Promo Revenue')}*100)`,
    },
    {
      name: 'Break-even Discount Pct', // Blank when every discount earns less than no promo
      width: 13,
      format: PLAIN_CENTS,
      value: (r) => getDiscountThresholds(r).breakEvenDiscountPct ?? '',
      formula: `IF(${thisSku('Lift Multiplier')}=0,"",IF(${breakEven}>0,(${breakEven})*100,""))`,
    },
  ];
  return tableSheet('Raw data', 'RawData', columns, rows, 2);
}

function retailersSheet({ rows, summary, tradeSpend }: ReportOptions): Sheet {
  const thisRetailer = (column: string) => `Retailers[[#This Row],[${column}]]`;
  const total = (column: string) =>
    `SUMPRODUCT((${allSkus('Retailer')}=${thisRetailer('Retailer')})*${allSkus(column)})`;
  const items = [...new Set(rows.map((row) => row.retailer))].map((retailer) => {
    const own = rows.filter((row) => row.retailer === retailer);
    const s = summarizePortfolio(own, 0);
    const share =
      summary.baselineRevenue > 0
        ? s.baselineRevenue / summary.baselineRevenue
        : own.length / rows.length;
    return { retailer, s, spendShare: tradeSpend * share };
  });

  const columns: ReportColumn<(typeof items)[number]>[] = [
    { name: 'Retailer', width: 20, value: (i) => i.retailer },
    {
      name: 'SKUs',
      width: 8,
      format: UNITS,
      value: (i) => i.s.skuCount,
      formula: `SUMPRODUCT(--(${allSkus('Retailer')}=${thisRetailer('Retailer')}))`,
    },
    {
      name: 'Everyday revenue',
      width: 13,
      format: USD,
      value: (i) => i.s.baselineRevenue,
      formula: total('Baseline Revenue'),
    },
    {
      name: 'Promo revenue',
      width: 13,
      format: USD,
      value: (i) => i.s.promoRevenue,
      formula: total('Promo Revenue'),
    },
    {
      name: 'Revenue change',
      width: 13,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.s.revenueDelta,
      formula: `${thisRetailer('Promo revenue')}-${thisRetailer('Everyday revenue')}`,
    },
    {
      name: 'Extra units',
      width: 11,
      format: UNITS_CHANGE,
      value: (i) => i.s.incrementalUnits,
      formula: total('Incremental Units'),
    },
    {
      name: 'Gross profit change',
      width: 14,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.s.incrementalGrossProfitBeforeSpend,
      formula: total('Incremental Gross Profit'),
    },
    {
      name: 'Trade spend share',
      width: 13,
      format: USD,
      value: (i) => i.spendShare,
      formula: total('Trade Spend Share'),
    },
    {
      name: 'Net incremental profit',
      width: 15,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.s.incrementalGrossProfitBeforeSpend - i.spendShare,
      formula: `${thisRetailer('Gross profit change')}-${thisRetailer('Trade spend share')}`,
    },
  ];
  return tableSheet('Retailers', 'Retailers', columns, items);
}

function discountCurveSheet({ filteredSkus, tradeSpend }: ReportOptions): Sheet {
  const thisPoint = (column: string) => `DiscountCurve[[#This Row],[${column}]]`;
  const discount = thisPoint('Discount');
  const units = `ROUND(${allSkus('Baseline Weekly Units')}*(1+${discount}*${allSkus('Lift Multiplier')}),0)`;
  const items = Array.from({ length: 41 }, (_, discountPct) => ({
    discountPct,
    s: summarizePortfolio(
      filteredSkus.map((sku) => calculateSkuRow(sku, discountPct)),
      tradeSpend,
    ),
  }));

  const columns: ReportColumn<(typeof items)[number]>[] = [
    {
      name: 'Discount',
      width: 11,
      format: PCT,
      style: { bold: true },
      value: (i) => i.discountPct / 100,
    },
    {
      name: 'Promo units',
      width: 13,
      format: UNITS,
      value: (i) => i.s.promoUnits,
      formula: `SUMPRODUCT(${units})`,
    },
    {
      name: 'Promo revenue',
      width: 14,
      format: USD,
      value: (i) => i.s.promoRevenue,
      formula: `SUMPRODUCT(${units}*${allSkus('Base Price')})*(1-${discount})`,
    },
    {
      name: 'Gross profit change',
      width: 14,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.s.incrementalGrossProfitBeforeSpend,
      formula: `SUMPRODUCT(${units}*(${allSkus('Base Price')}*(1-${discount})-${allSkus('Unit Cost')}))-SUM(${allSkus('Baseline Gross Profit')})`,
    },
    {
      name: 'Net incremental profit',
      width: 15,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.s.netIncrementalProfit,
      formula: `${thisPoint('Gross profit change')}-Trade_Spend`,
    },
    {
      name: 'Beats no promo',
      width: 12,
      value: (i) => (i.s.netIncrementalProfit > 0 ? 'Yes' : 'No'),
      formula: `IF(${thisPoint('Net incremental profit')}>0,"Yes","No")`,
    },
  ];
  return {
    ...tableSheet('Discount curve', 'DiscountCurve', columns, items),
    highlight: {
      range: `A2:${columnLetter(columns.length - 1)}${items.length + 1}`,
      when: 'ROUND($A2-Promo_Discount,4)=0',
    },
  };
}

type Optimization = ReturnType<typeof runMultiSkuOptimization>;

function optimizerSheet({ discountPct }: ReportOptions, optimization: Optimization): Sheet {
  const columns: ReportColumn<Optimization['skuResults'][number]>[] = [
    { name: 'SKU ID', width: 15, format: TEXT, value: (r) => r.sku.id },
    { name: 'SKU name', width: 30, value: (r) => r.sku.name },
    { name: 'Retailer', width: 14, value: (r) => r.sku.retailer },
    { name: 'Your discount', width: 11, format: PCT, value: () => discountPct / 100 },
    {
      name: 'Best discount',
      width: 11,
      format: PCT,
      style: { bold: true },
      value: (r) => r.optimalDiscountPct / 100,
    },
    {
      name: 'Best with no limits',
      width: 12,
      format: PCT,
      value: (r) => r.unconstrainedOptimalPct / 100,
    },
    {
      name: 'Margin at best discount',
      width: 13,
      format: PCT_1,
      value: (r) => r.optimalRow.promoMarginPctBeforeSpend / 100,
    },
    {
      name: 'Gross profit change',
      width: 13,
      format: USD_CHANGE,
      signed: true,
      value: (r) => r.profitGainVsCurrent,
    },
    { name: 'Set by', width: 26, value: (r) => SET_BY_LABELS[r.bindingConstraint] },
  ];
  return tableSheet('Optimizer', 'Optimizer', columns, optimization.skuResults, 2);
}

function scenariosSheet(options: ReportOptions, optimization: Optimization): Sheet {
  const { filteredSkus, summary, discountPct, tradeSpend, savedScenarios, retailerLabel } = options;
  const types = {
    quick: 'Quick scenario',
    current: 'Current run',
    optimal: 'Best mix, average discount',
  };
  const ratio = (pct: number | null | undefined) => (pct == null ? 'N/A' : pct / 100);

  const items = [
    ...buildScenarioBenchmarks(filteredSkus, { discountPct, summary }, optimization).map((b) => ({
      name: b.label,
      type:
        b.kind === 'quick' &&
        b.discountPct === discountPct &&
        b.summary.tradeSpend === tradeSpend
          ? 'Quick scenario, current run'
          : types[b.kind],
      view: retailerLabel,
      skus: b.summary.skuCount,
      discount: b.discountPct / 100,
      tradeSpend: b.summary.tradeSpend,
      extraUnits: b.summary.incrementalUnits,
      promoRevenue: b.summary.promoRevenue,
      margin: b.summary.promoMarginPct / 100,
      net: b.summary.netIncrementalProfit,
      roi: ratio(b.summary.totalRoiPct),
      roiOnSpend: ratio(b.summary.roiPct),
      savedOn: null as string | null,
    })),
    ...savedScenarios.map((sc) => ({
      name: sc.name,
      type: sc.mode === 'Uniform' ? 'Saved' : 'Saved mix, average discount',
      view: sc.retailerLabel,
      skus: sc.skuCount,
      discount: sc.discountPctNumeric / 100,
      tradeSpend: sc.tradeSpend,
      extraUnits: sc.incrementalUnits,
      promoRevenue: sc.promoRevenue,
      margin: sc.promoMarginPct / 100,
      net: sc.netIncrementalProfit,
      roi: ratio(sc.totalRoiPct),
      roiOnSpend: ratio(sc.roiPct),
      savedOn: sc.createdAt as string | null,
    })),
  ];

  const columns: ReportColumn<(typeof items)[number]>[] = [
    { name: 'Scenario', width: 32, value: (i) => i.name },
    { name: 'Type', width: 27, value: (i) => i.type },
    { name: 'Retailer view', width: 15, value: (i) => i.view },
    { name: 'SKUs', width: 8, format: UNITS, value: (i) => i.skus },
    { name: 'Discount', width: 10, format: PCT, value: (i) => i.discount },
    { name: 'Trade spend', width: 11, format: USD, value: (i) => i.tradeSpend },
    { name: 'Extra units', width: 11, format: UNITS_CHANGE, value: (i) => i.extraUnits },
    { name: 'Promo revenue', width: 12, format: USD, value: (i) => i.promoRevenue },
    { name: 'Margin after trade spend', width: 13, format: PCT_1, value: (i) => i.margin },
    {
      name: 'Net incremental profit',
      width: 15,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.net,
    },
    {
      name: 'ROI on total promo cost',
      width: 13,
      format: PCT_CHANGE,
      signed: true,
      value: (i) => i.roi,
    },
    {
      name: 'ROI on trade spend only',
      width: 13,
      format: PCT_CHANGE,
      signed: true,
      value: (i) => i.roiOnSpend,
    },
    ...(savedScenarios.length > 0
      ? [{ name: 'Saved on', width: 12, value: (i: (typeof items)[number]) => i.savedOn }]
      : []),
  ];
  return tableSheet('Scenarios', 'Scenarios', columns, items);
}

/* ---------------------------------------------------------------------------
 * Summary: the page people read first. Row numbers are fixed, formulas rely on them
 * --------------------------------------------------------------------------- */

const ROW = {
  discount: 5,
  tradeSpend: 6,
  weekly: 11,
  units: 12,
  revenue: 13,
  grossProfit: 14,
  spendLine: 15,
  profitAfterSpend: 16,
  margin: 17,
  net: 20,
  discountCost: 21,
  totalCost: 22,
  skuRows: 27,
  appNet: 28,
};

/** The two charts beside the summary. They follow the yellow input cells */
function summaryCharts({ rows }: ReportOptions): Chart[] {
  const summary = (column: string, row: number): ChartCells => ({
    sheet: 'Summary',
    column,
    from: row,
  });
  const curve = (column: string): ChartCells => ({
    sheet: 'Discount curve',
    column,
    from: 2,
    to: 42,
  });
  const retailers = (column: string): ChartCells => ({
    sheet: 'Retailers',
    column,
    from: 2,
    to: new Set(rows.map((row) => row.retailer)).size + 1,
  });
  const yourDiscount = summary('C', ROW.weekly);

  return [
    {
      kind: 'line',
      title: 'Weekly profit by discount',
      altText:
        'Line chart of net incremental profit at every discount from 0% to 40%. A yellow dot marks the chosen discount.',
      xTitle: 'Discount',
      yTitle: 'Net profit vs no promo',
      xFormat: PCT,
      yFormat: '$#,##0;-$#,##0;$0',
      labelFormat: USD_CHANGE,
      xRange: { min: 0, max: 0.4, step: 0.05 },
      series: [
        {
          name: { sheet: 'Discount curve', column: 'E', from: 1 },
          x: curve('A'),
          y: curve('E'),
          color: CHART_PROMO,
        },
        {
          name: yourDiscount,
          x: summary('B', ROW.discount),
          y: summary('B', ROW.net),
          color: CHART_CHOSEN,
          show: 'point',
        },
      ],
      place: { fromColumn: 6, fromRow: 3, toColumn: 16, toRow: 17 },
    },
    {
      kind: 'columns',
      title: 'Weekly revenue by retailer',
      altText: 'Column chart of weekly revenue by retailer, without a promo and at the chosen discount.',
      yFormat: '$#,##0',
      series: [
        {
          name: summary('B', ROW.weekly),
          x: retailers('A'),
          y: retailers('C'),
          color: CHART_NO_PROMO,
        },
        {
          name: yourDiscount,
          x: retailers('A'),
          y: retailers('D'),
          color: CHART_PROMO,
          show: 'labels',
        },
      ],
      place: { fromColumn: 6, fromRow: 18, toColumn: 16, toRow: 29 },
    },
  ];
}

function summarySheet(options: ReportOptions, date: Date): Sheet {
  const { summary: s, discountPct, tradeSpend, rows: skuRows } = options;
  const rows: Sheet['rows'] = [];
  const put = (row: number, cells: Array<Cell | null>) => {
    rows[row - 1] = cells;
  };
  const total = (column: string) => `SUM(${allSkus(column)})`;

  const heading = (...labels: string[]): Cell[] =>
    Array.from({ length: 5 }, (_, i) => ({
      value: labels[i] ?? null,
      style: { ...HEADER, align: i === 0 ? 'left' : 'right' },
    }));

  /** Label, one value, and a short explanation */
  const fact = (label: string, cell: Cell, note?: string): Array<Cell | null> => [
    { value: label, style: BODY },
    { ...cell, style: { ...BODY, align: 'right', ...cell.style } },
    note ? { value: `  ${note}`, style: NOTE } : null,
  ];

  /** Label, no promo, promo, change, change % */
  const compare = (
    row: number,
    label: string,
    before: { value: number; formula?: string },
    after: { value: number; formula: string },
    formats: { value: string; change: string; percent?: boolean },
  ) => {
    const number = (format: string, bold = false): CellStyle => ({
      ...BODY,
      align: 'right',
      format,
      bold,
    });
    const inPoints = formats.value === PCT_1;
    const change = (after.value - before.value) * (inPoints ? 100 : 1);
    put(row, [
      { value: label, style: BODY },
      { ...before, style: number(formats.value) },
      { ...after, style: number(formats.value, true) },
      {
        value: change,
        formula: inPoints ? `(C${row}-B${row})*100` : `C${row}-B${row}`,
        style: number(formats.change),
      },
      formats.percent
        ? {
            value: before.value === 0 ? '' : change / before.value,
            formula: `IF(B${row}=0,"",D${row}/B${row})`,
            style: number(PCT_CHANGE),
          }
        : { value: null, style: BODY },
    ]);
  };

  put(1, [
    {
      value: 'Promo Lift & Margin Simulator',
      style: { bold: true, size: 18, color: BRAND },
    },
  ]);
  put(2, [
    {
      value: buildVerdict(s, discountPct),
      formula: `IF(AND(Promo_Discount=0,Trade_Spend=0),"No promo is running. Raise the discount to test one.",ROUND(Promo_Discount*100,1)&"% off earns "&IF(ROUND(B${ROW.net},0)=0,"the same as no promo",TEXT(ABS(B${ROW.net}),"$#,##0")&IF(B${ROW.net}>0," more"," less")&" a week than no promo"))`,
      style: { size: 13, color: MUTED },
    },
  ]);

  put(4, heading('Inputs'));
  const typed: CellStyle = { ...INPUT, fill: 'FEF9C3', bold: true };
  put(
    ROW.discount,
    fact(
      'Discount',
      { value: discountPct / 100, style: { ...typed, format: PCT_1 } },
      'Change the two yellow cells to test another promo.',
    ),
  );
  put(
    ROW.tradeSpend,
    fact(
      'Trade spend',
      { value: tradeSpend, style: { ...typed, format: USD } },
      'One fixed cost for every SKU in this file.',
    ),
  );
  put(7, fact('Retailer view', { value: options.retailerLabel }));
  put(8, fact('Data', { value: options.customDataSource ?? 'Synthetic sample' }));
  put(9, fact('Exported', { value: formatDateStamp(date) }));

  // The chosen discount is a column name here and a label in both charts
  const weekly = heading('Weekly result', 'No promo', `${discountPct}% off`, 'Change', 'Change %');
  weekly[2].formula = 'ROUND(Promo_Discount*100,1)&"% off"';
  put(ROW.weekly, weekly);
  compare(
    ROW.units,
    'Units sold',
    { value: s.baselineUnits, formula: total('Baseline Weekly Units') },
    { value: s.promoUnits, formula: total('Promo Units') },
    { value: UNITS, change: UNITS_CHANGE, percent: true },
  );
  const dollars = { value: USD, change: USD_CHANGE, percent: true };
  compare(
    ROW.revenue,
    'Gross revenue',
    { value: s.baselineRevenue, formula: total('Baseline Revenue') },
    { value: s.promoRevenue, formula: total('Promo Revenue') },
    dollars,
  );
  compare(
    ROW.grossProfit,
    'Gross profit before trade spend',
    { value: s.baselineGrossProfit, formula: total('Baseline Gross Profit') },
    { value: s.promoGrossProfitBeforeSpend, formula: total('Promo Gross Profit') },
    dollars,
  );
  compare(
    ROW.spendLine,
    'Trade spend',
    { value: 0 },
    { value: tradeSpend, formula: 'Trade_Spend' },
    { value: '$#,##0', change: USD_CHANGE },
  );
  compare(
    ROW.profitAfterSpend,
    'Gross profit after trade spend',
    { value: s.baselineGrossProfit, formula: `B${ROW.grossProfit}-B${ROW.spendLine}` },
    { value: s.promoGrossProfitAfterSpend, formula: `C${ROW.grossProfit}-C${ROW.spendLine}` },
    dollars,
  );
  const margin = (column: string) =>
    `IF(${column}${ROW.revenue}=0,0,${column}${ROW.profitAfterSpend}/${column}${ROW.revenue})`;
  compare(
    ROW.margin,
    'Margin after trade spend',
    { value: s.baselineMarginPct / 100, formula: margin('B') },
    { value: s.promoMarginPct / 100, formula: margin('C') },
    { value: PCT_1, change: '+0.0" pts";-0.0" pts";0.0" pts"' },
  );

  put(19, heading('Return on the promo'));
  const roi = (pct: number | null, cost: string): Cell => ({
    value: pct === null ? 'N/A' : pct / 100,
    formula: `IF(${cost}=0,"N/A",B${ROW.net}/${cost})`,
    style: { format: PCT_CHANGE },
  });
  put(
    ROW.net,
    fact(
      'Net incremental profit',
      {
        value: s.netIncrementalProfit,
        formula: `D${ROW.profitAfterSpend}`,
        style: { format: USD_CHANGE, bold: true },
      },
      'Profit after trade spend, against running no promo.',
    ),
  );
  put(
    ROW.discountCost,
    fact(
      'Price discount cost',
      { value: s.markdownCost, formula: total('Price Discount Cost'), style: { format: USD } },
      'Promo units × the price cut. Already inside gross profit.',
    ),
  );
  put(
    ROW.totalCost,
    fact(
      'Total promo cost',
      {
        value: s.totalPromoInvestment,
        formula: `B${ROW.discountCost}+Trade_Spend`,
        style: { format: USD },
      },
      'Price discount cost + trade spend.',
    ),
  );
  put(
    23,
    fact(
      'ROI on total promo cost',
      roi(s.totalRoiPct, `B${ROW.totalCost}`),
      'Net incremental profit ÷ total promo cost.',
    ),
  );
  put(
    24,
    fact(
      'ROI on trade spend only',
      roi(s.roiPct, 'Trade_Spend'),
      'Leaves out the cost of the price cut, so it looks higher.',
    ),
  );

  put(26, heading('Control totals'));
  put(
    ROW.skuRows,
    fact(
      'SKU rows in this file',
      { value: skuRows.length, formula: `ROWS(${allSkus('SKU ID')})`, style: { format: UNITS } },
      'One row per SKU and retailer.',
    ),
  );
  put(
    ROW.appNet,
    fact(
      'Net incremental profit in the app',
      { value: s.netIncrementalProfit, style: { format: '+$#,##0.00;-$#,##0.00;$0.00' } },
      'Fixed at the moment of export.',
    ),
  );
  put(
    29,
    fact(
      'This file matches the app',
      {
        value: 'Yes',
        formula: `IF(ABS(B${ROW.net}-B${ROW.appNet})<0.005,"Yes","No, inputs changed")`,
      },
      'Optimizer and Scenarios tabs stay as exported.',
    ),
  );

  return {
    name: 'Summary',
    widths: [34, 20, 16, 16, 12, 3],
    charts: summaryCharts(options),
    hideGridLines: true,
    rowHeights: { 1: 30, 2: 24 },
    rows: Array.from(rows, (row) => row ?? []),
    signColors: [
      `D${ROW.units}:E${ROW.grossProfit}`,
      `D${ROW.profitAfterSpend}:E${ROW.margin}`,
      `B${ROW.net}`,
      'B23:B24',
    ],
    inputLimits: [
      { cell: `B${ROW.discount}`, min: 0, max: 0.4, message: 'Enter a discount from 0% to 40%.' },
      { cell: `B${ROW.tradeSpend}`, min: 0, max: 1e9, message: 'Enter trade spend of $0 or more.' },
    ],
  };
}

function notesSheet({ constraints }: ReportOptions): Sheet {
  const notes: Array<[string, string]> = [
    [
      'Elasticity',
      'How strongly sales react to a price cut. Unit lift = discount × elasticity, so 10% off at 3.6x sells 36% more units.',
    ],
    [
      'Raw data tab',
      'One row per SKU and retailer, as plain numbers. "Baseline" is a week with no promo, "Lift Multiplier" is elasticity.',
    ],
    [
      'Load it back in',
      'Open the Raw data tab, choose File, Save As, CSV UTF-8. Then use Import CSV in the simulator.',
    ],
    ['Promo units', 'Weekly units × (1 + unit lift), rounded to whole units.'],
    [
      'Price discount cost',
      'Promo units × the price cut. It is already inside gross profit, so do not subtract it again.',
    ],
    [
      'Net incremental profit',
      'Gross profit change minus trade spend: what the promo earns compared with no promo.',
    ],
    [
      'Trade spend share',
      'Trade spend is one fixed cost. It is split by everyday revenue only so that rows add up to the total.',
    ],
    [
      'Break-even discount',
      'The deepest discount that still earns as much gross profit as no promo, before trade spend.',
    ],
    [
      'Optimizer and Scenarios tabs',
      'Values from the moment of export. They do not change when you edit the inputs.',
    ],
    [
      'Optimizer limits at export',
      `Lowest margin ${constraints.marginFloorPct}%, deepest discount ${constraints.maxDiscountPct}%, trade spend cap ${formatCurrency(constraints.budgetCap)}.`,
    ],
    [
      'Not in this model',
      'Shoppers stocking up, one SKU taking sales from another, and any effect of trade spend on units sold.',
    ],
    ['Blue numbers', 'Typed-in values. Black numbers are formulas.'],
  ];
  return {
    name: 'Notes',
    widths: [30, 110],
    hideGridLines: true,
    rows: [
      ['Term', 'What it means'].map((value) => ({ value, style: HEADER })),
      ...notes.map(([term, meaning]) => [
        { value: term, style: { ...BODY, bold: true } },
        { value: meaning, style: { ...BODY, wrap: true } },
      ]),
    ],
  };
}

/** Builds the report in memory. Kept apart from the download so it can be tested */
export function buildReportWorkbook(
  options: ReportOptions,
  date = new Date(),
): Promise<Uint8Array> {
  const optimization = runMultiSkuOptimization(
    options.filteredSkus,
    options.discountPct,
    options.tradeSpend,
    options.constraints,
  );
  return buildXlsx({
    title: 'Promo Lift & Margin Simulator report',
    names: {
      Promo_Discount: `Summary!$B$${ROW.discount}`,
      Trade_Spend: `Summary!$B$${ROW.tradeSpend}`,
    },
    sheets: [
      summarySheet(options, date),
      rawDataSheet(options),
      retailersSheet(options),
      discountCurveSheet(options),
      optimizerSheet(options, optimization),
      scenariosSheet(options, optimization),
      notesSheet(options),
    ],
  });
}

/** Example: CPG Promo Simulator 2026-12-20.xlsx */
export function buildExportWorkbookFilename(date: Date = new Date()): string {
  return `CPG Promo Simulator ${formatDateStamp(date)}.xlsx`;
}

/** Builds the report and downloads it in the browser */
export async function exportReportWorkbook(options: ReportOptions): Promise<string> {
  const filename = buildExportWorkbookFilename();
  const bytes = await buildReportWorkbook(options);
  downloadBlob(
    new Blob([bytes as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename,
  );
  return filename;
}
