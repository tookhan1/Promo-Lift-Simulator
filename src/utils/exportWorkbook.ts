/**
 * ============================================================================
 * EXCEL REPORT: src/utils/exportWorkbook.ts
 * ============================================================================
 * The numbers behind the screen and the PowerPoint deck, as a workbook with live
 * formulas. Change the discount or trade spend on the Summary tab and it recalculates.
 *
 *   Summary         inputs, weekly result, return, control totals
 *   SKU detail      one row per SKU and retailer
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
import { COLORS } from './deckTheme.ts';
import { downloadBlob } from './exportCsv.ts';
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

const MUTED = COLORS.slateBar;
const HEADER: CellStyle = { bold: true, color: 'FFFFFF', fill: COLORS.surfaceAlt, wrap: true };
const BODY: CellStyle = { lineBelow: 'E2E8F0' };
/** Blue text marks a typed-in number, black a formula: the usual finance convention */
const INPUT: CellStyle = { ...BODY, color: '1D4ED8' };
const NOTE: CellStyle = { italic: true, color: MUTED };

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

/** Column of the SKU detail table: every row, or only the row the formula is in */
const allSkus = (column: string) => `SkuDetail[${column}]`;
const thisSku = (column: string) => `SkuDetail[[#This Row],[${column}]]`;

function skuDetailSheet({ rows, summary, tradeSpend }: ReportOptions): Sheet {
  const spendShare = (row: SkuSimulationRow) =>
    summary.baselineRevenue > 0
      ? (tradeSpend * row.baselineRevenue) / summary.baselineRevenue
      : tradeSpend / rows.length;
  const grossProfitChange = (row: SkuSimulationRow) =>
    row.promoGrossProfitBeforeSpend - row.baselineGrossProfit;
  const breakEven = `(${thisSku('Everyday price')}-${thisSku('Unit cost')})/${thisSku('Everyday price')}-1/${thisSku('Elasticity')}`;

  const columns: ReportColumn<SkuSimulationRow>[] = [
    { name: 'SKU ID', width: 15, format: TEXT, value: (r) => r.id },
    { name: 'SKU name', width: 30, value: (r) => r.name },
    { name: 'Category', width: 13, value: (r) => r.category },
    { name: 'Retailer', width: 13, value: (r) => r.retailer },
    {
      name: 'Everyday price',
      width: 11,
      format: USD_CENTS,
      style: INPUT,
      value: (r) => r.basePrice,
    },
    { name: 'Unit cost', width: 10, format: USD_CENTS, style: INPUT, value: (r) => r.unitCost },
    {
      name: 'Weekly units',
      width: 10,
      format: UNITS,
      style: INPUT,
      value: (r) => r.baselineWeeklyUnits,
    },
    {
      name: 'Elasticity',
      width: 11,
      format: '0.0#"x"',
      style: INPUT,
      value: (r) => r.liftMultiplier,
    },
    {
      name: 'Planned discount',
      width: 11,
      format: PCT_1,
      style: INPUT,
      value: (r) => r.promoDiscountPct / 100,
    },
    {
      name: 'Promo price',
      width: 10,
      format: USD_CENTS,
      value: (r) => r.promoPrice,
      formula: `${thisSku('Everyday price')}*(1-Promo_Discount)`,
    },
    {
      name: 'Unit lift',
      width: 9,
      format: PCT_1,
      value: (r) => r.liftPct,
      formula: `Promo_Discount*${thisSku('Elasticity')}`,
    },
    {
      name: 'Promo units',
      width: 10,
      format: UNITS,
      value: (r) => r.promoUnits,
      formula: `ROUND(${thisSku('Weekly units')}*(1+${thisSku('Unit lift')}),0)`,
    },
    {
      name: 'Extra units',
      width: 10,
      format: UNITS_CHANGE,
      value: (r) => r.incrementalUnits,
      formula: `${thisSku('Promo units')}-${thisSku('Weekly units')}`,
    },
    {
      name: 'Everyday revenue',
      width: 11,
      format: USD,
      value: (r) => r.baselineRevenue,
      formula: `${thisSku('Weekly units')}*${thisSku('Everyday price')}`,
    },
    {
      name: 'Promo revenue',
      width: 11,
      format: USD,
      value: (r) => r.promoRevenue,
      formula: `${thisSku('Promo units')}*${thisSku('Promo price')}`,
    },
    {
      name: 'Revenue change',
      width: 11,
      format: USD_CHANGE,
      signed: true,
      value: (r) => r.revenueLift,
      formula: `${thisSku('Promo revenue')}-${thisSku('Everyday revenue')}`,
    },
    {
      name: 'Everyday gross profit',
      width: 13,
      format: USD,
      value: (r) => r.baselineGrossProfit,
      formula: `${thisSku('Weekly units')}*(${thisSku('Everyday price')}-${thisSku('Unit cost')})`,
    },
    {
      name: 'Promo gross profit',
      width: 13,
      format: USD,
      value: (r) => r.promoGrossProfitBeforeSpend,
      formula: `${thisSku('Promo units')}*(${thisSku('Promo price')}-${thisSku('Unit cost')})`,
    },
    {
      name: 'Gross profit change',
      width: 13,
      format: USD_CHANGE,
      signed: true,
      value: grossProfitChange,
      formula: `${thisSku('Promo gross profit')}-${thisSku('Everyday gross profit')}`,
    },
    {
      name: 'Price discount cost',
      width: 13,
      format: USD,
      value: (r) => r.markdownCost,
      formula: `${thisSku('Promo units')}*(${thisSku('Everyday price')}-${thisSku('Promo price')})`,
    },
    {
      name: 'Trade spend share',
      width: 12,
      format: USD,
      value: spendShare,
      formula: `IF(SUM(${allSkus('Everyday revenue')})=0,Trade_Spend/ROWS(${allSkus('SKU ID')}),Trade_Spend*${thisSku('Everyday revenue')}/SUM(${allSkus('Everyday revenue')}))`,
    },
    {
      name: 'Net incremental profit',
      width: 15,
      format: USD_CHANGE,
      signed: true,
      value: (r) => grossProfitChange(r) - spendShare(r),
      formula: `${thisSku('Gross profit change')}-${thisSku('Trade spend share')}`,
    },
    {
      name: 'Everyday margin',
      width: 10,
      format: PCT_1,
      value: (r) => r.baseMarginPct / 100,
      formula: `IF(${thisSku('Everyday revenue')}=0,0,${thisSku('Everyday gross profit')}/${thisSku('Everyday revenue')})`,
    },
    {
      name: 'Promo margin',
      width: 10,
      format: PCT_1,
      value: (r) => r.promoMarginPctBeforeSpend / 100,
      formula: `IF(${thisSku('Promo revenue')}=0,0,${thisSku('Promo gross profit')}/${thisSku('Promo revenue')})`,
    },
    {
      name: 'Break-even discount',
      width: 12,
      format: PCT_1,
      value: (r) => {
        const { breakEvenDiscountPct } = getDiscountThresholds(r);
        return breakEvenDiscountPct === null ? 'None' : breakEvenDiscountPct / 100;
      },
      formula: `IF(${thisSku('Elasticity')}=0,"None",IF(${breakEven}>0,${breakEven},"None"))`,
    },
  ];
  return tableSheet('SKU detail', 'SkuDetail', columns, rows, 2);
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
      formula: total('Everyday revenue'),
    },
    {
      name: 'Promo revenue',
      width: 13,
      format: USD,
      value: (i) => i.s.promoRevenue,
      formula: total('Promo revenue'),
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
      formula: total('Extra units'),
    },
    {
      name: 'Gross profit change',
      width: 14,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.s.incrementalGrossProfitBeforeSpend,
      formula: total('Gross profit change'),
    },
    {
      name: 'Trade spend share',
      width: 13,
      format: USD,
      value: (i) => i.spendShare,
      formula: total('Trade spend share'),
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
  const units = `ROUND(${allSkus('Weekly units')}*(1+${discount}*${allSkus('Elasticity')}),0)`;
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
      formula: `SUMPRODUCT(${units}*${allSkus('Everyday price')})*(1-${discount})`,
    },
    {
      name: 'Gross profit change',
      width: 14,
      format: USD_CHANGE,
      signed: true,
      value: (i) => i.s.incrementalGrossProfitBeforeSpend,
      formula: `SUMPRODUCT(${units}*(${allSkus('Everyday price')}*(1-${discount})-${allSkus('Unit cost')}))-SUM(${allSkus('Everyday gross profit')})`,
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
  return tableSheet('Discount curve', 'DiscountCurve', columns, items);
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
  const { filteredSkus, summary, discountPct, savedScenarios, retailerLabel } = options;
  const types = {
    quick: 'Quick scenario',
    current: 'Current run',
    optimal: 'Best mix, average discount',
  };
  const ratio = (pct: number | null | undefined) => (pct == null ? 'N/A' : pct / 100);

  const items = [
    ...buildScenarioBenchmarks(filteredSkus, { discountPct, summary }, optimization).map((b) => ({
      name: b.label,
      type: types[b.kind],
      view: retailerLabel,
      discount: b.discountPct / 100,
      tradeSpend: b.summary.tradeSpend,
      extraUnits: b.summary.incrementalUnits,
      promoRevenue: b.summary.promoRevenue,
      margin: b.summary.promoMarginPct / 100,
      net: b.summary.netIncrementalProfit,
      roi: ratio(b.summary.totalRoiPct),
      savedOn: null as string | null,
    })),
    ...savedScenarios.map((sc) => ({
      name: sc.name,
      type: sc.mode === 'Uniform' ? 'Saved' : 'Saved mix, average discount',
      view: sc.retailerLabel,
      discount: sc.discountPctNumeric / 100,
      tradeSpend: sc.tradeSpend,
      extraUnits: sc.incrementalUnits,
      promoRevenue: sc.promoRevenue,
      margin: sc.promoMarginPct / 100,
      net: sc.netIncrementalProfit,
      roi: ratio(sc.totalRoiPct),
      savedOn: sc.createdAt as string | null,
    })),
  ];

  const columns: ReportColumn<(typeof items)[number]>[] = [
    { name: 'Scenario', width: 32, value: (i) => i.name },
    { name: 'Type', width: 27, value: (i) => i.type },
    { name: 'Retailer view', width: 15, value: (i) => i.view },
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
      style: { bold: true, size: 18, color: COLORS.surfaceAlt },
    },
  ]);
  put(2, [
    {
      value: buildVerdict(s, discountPct),
      formula: `IF(AND(Promo_Discount=0,Trade_Spend=0),"No promo is running. Raise the discount to test one.",ROUND(Promo_Discount*100,1)&"% off earns "&IF(ROUND(B${ROW.net},0)=0,"the same as no promo",TEXT(ABS(B${ROW.net}),"$#,##0")&IF(B${ROW.net}>0," more"," less")&" a week than no promo"))`,
      style: { size: 13, color: '475569' },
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

  put(11, heading('Weekly result', 'No promo', 'Promo', 'Change', 'Change %'));
  compare(
    ROW.units,
    'Units sold',
    { value: s.baselineUnits, formula: total('Weekly units') },
    { value: s.promoUnits, formula: total('Promo units') },
    { value: UNITS, change: UNITS_CHANGE, percent: true },
  );
  const dollars = { value: USD, change: USD_CHANGE, percent: true };
  compare(
    ROW.revenue,
    'Gross revenue',
    { value: s.baselineRevenue, formula: total('Everyday revenue') },
    { value: s.promoRevenue, formula: total('Promo revenue') },
    dollars,
  );
  compare(
    ROW.grossProfit,
    'Gross profit before trade spend',
    { value: s.baselineGrossProfit, formula: total('Everyday gross profit') },
    { value: s.promoGrossProfitBeforeSpend, formula: total('Promo gross profit') },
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
      { value: s.markdownCost, formula: total('Price discount cost'), style: { format: USD } },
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
    widths: [34, 20, 16, 16, 12],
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
      skuDetailSheet(options),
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
