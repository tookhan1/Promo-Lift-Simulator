/**
 * Slide 4 of the PowerPoint export: which SKUs earn more than no promo at the chosen
 * discount, and which earn less. A table with a real, editable bar chart laid over its
 * last column, so every bar sits in the row of its SKU.
 */

import type PptxGenJS from 'pptxgenjs';
import { type PlanningSlideContext } from './deckScenarioSlides.ts';
import {
  addTableNote,
  applyContentChrome,
  COLORS,
  FONT,
  headerCells,
  rowCells,
  signColor,
  TABLE_STYLE,
} from './deckTheme.ts';
import { formatCurrency, formatSignedCurrency, getDiscountThresholds } from './promoMath.ts';

const MAX_ROWS = 9;
const TOP = 1.24;
const HEADER_HEIGHT = 0.3;
/** Inches between the table header and the note */
const ROOM = 3.24;
/** SKU, retailer, best discount, break-even, bars */
const COLUMN_WIDTHS = [2.75, 1.13, 1.02, 0.85, 3.15];
const BAR_WIDTH = COLUMN_WIDTHS[4];
/** Longer names would take three lines and push the rows away from their bars */
const MAX_NAME_LENGTH = 72;

/** The answer of the slide in one sentence */
function buildTitle(discountPct: number, changes: number[], firstName: string): string {
  if (discountPct === 0) return 'No discount picked, so no SKU changes';
  const winners = changes.filter((change) => change > 0).length;
  const start = `At ${discountPct}% off,`;
  const end = 'more than no promo';
  if (changes.length === 1) {
    if (changes[0] === 0) return `${start} ${firstName} earns the same as no promo`;
    return `${start} ${firstName} earns ${winners === 1 ? 'more' : 'less'} than no promo`;
  }
  if (winners === changes.length) return `${start} all ${changes.length} SKUs earn ${end}`;
  if (winners === 0) return `${start} none of the ${changes.length} SKUs earns ${end}`;
  return `${start} ${winners} of ${changes.length} SKUs ${winners === 1 ? 'earns' : 'earn'} ${end}`;
}

/** PowerPoint breaks a label over two lines when it is wider than a fifth of the chart */
function labelFormat(largest: number): string {
  if (largest >= 1_000_000) return '+$#,##0.0,,"M";-$#,##0.0,,"M";$0';
  if (largest >= 100_000) return '+$#,##0.0,"K";-$#,##0.0,"K";$0';
  return '+$#,##0;-$#,##0;$0';
}

export function addSkuProfitSlide(ctx: PlanningSlideContext): void {
  const { pptx, optimization, summary, discountPct } = ctx;
  const slide = pptx.addSlide();

  const all = optimization.skuResults.map(({ sku, currentRow, unconstrainedOptimalPct }) => ({
    name:
      sku.name.length > MAX_NAME_LENGTH ? `${sku.name.slice(0, MAX_NAME_LENGTH - 1)}…` : sku.name,
    retailer: sku.retailer,
    bestDiscountPct: unconstrainedOptimalPct,
    breakEvenPct: getDiscountThresholds(sku).breakEvenDiscountPct,
    change: Math.round(currentRow.promoGrossProfitBeforeSpend - currentRow.baselineGrossProfit),
    isPastBreakEven: discountPct > (getDiscountThresholds(sku).breakEvenDiscountPct ?? 0),
  }));
  // With many SKUs the biggest moves matter most, up or down. Shown from best to worst
  const shown = [...all]
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, MAX_ROWS)
    .sort((a, b) => b.change - a.change);

  const together = formatSignedCurrency(summary.incrementalGrossProfitBeforeSpend);
  applyContentChrome(
    slide,
    buildTitle(
      discountPct,
      all.map((sku) => sku.change),
      all[0]?.name ?? '',
    ),
    `Change in weekly gross profit. ${
      summary.tradeSpend > 0
        ? `${together} together, or ${formatSignedCurrency(summary.netIncrementalProfit)} after ${formatCurrency(summary.tradeSpend)} trade spend`
        : `${together} together, with no trade spend entered`
    }`,
    4,
    ctx,
  );

  const rowHeight = Math.min(0.42, ROOM / Math.max(shown.length, 1));
  const rows: PptxGenJS.TableRow[] = [
    headerCells(
      ['SKU', 'Retailer', '>Best discount', '>Break-even', 'Weekly profit vs no promo'],
      8.4,
    ),
    ...shown.map((sku, idx) => {
      const { text, num } = rowCells(idx);
      return [
        text(sku.name),
        text(sku.retailer),
        num(`${sku.bestDiscountPct}%`),
        num(
          sku.breakEvenPct === null ? 'None' : `${sku.breakEvenPct.toFixed(1)}%`,
          sku.isPastBreakEven ? COLORS.loss : COLORS.ink,
        ),
        text(''),
      ];
    }),
  ];
  slide.addTable(rows, {
    ...TABLE_STYLE,
    y: TOP,
    colW: COLUMN_WIDTHS,
    rowH: [HEADER_HEIGHT, ...shown.map(() => rowHeight)],
    fontSize: 8.6,
    margin: [2, 6, 2, 6],
  });

  // Room past the longest bars for their values, wider for longer numbers
  const lowest = Math.min(...shown.map((sku) => sku.change), 0);
  const highest = Math.max(...shown.map((sku) => sku.change), 0);
  const largest = Math.max(highest, -lowest);
  const labelWidth = 0.1 + Math.min(formatSignedCurrency(largest).length, 8) * 0.08; // Inches
  const labelRoom = (Math.max(highest - lowest, 1) * labelWidth) / (BAR_WIDTH - 2 * labelWidth);
  slide.addChart(
    pptx.ChartType.bar,
    [
      {
        name: 'Weekly profit vs no promo',
        labels: shown.map((sku) => sku.name),
        values: shown.map((sku) => sku.change),
      },
    ],
    {
      x: TABLE_STYLE.x + TABLE_STYLE.w - BAR_WIDTH,
      y: TOP + HEADER_HEIGHT,
      w: BAR_WIDTH,
      h: rowHeight * shown.length,
      layout: { x: 0, y: 0, w: 1, h: 1 }, // Bars use the full height, so they line up with the rows
      barDir: 'bar',
      barGapWidthPct: 90,
      chartColors: shown.map((sku) => signColor(sku.change, COLORS.baseline)),
      showLegend: false,
      // Best SKU on top. The library writes this value fine, only its type leaves it out
      catAxisOrientation: 'maxMin' as 'minMax',
      catAxisLabelPos: 'none', // The table already names them
      catAxisLabelColor: COLORS.steel,
      catAxisLabelFontFace: FONT,
      catAxisLineColor: COLORS.baseline,
      catAxisMajorTickMark: 'none',
      catGridLine: { style: 'none' },
      valAxisHidden: true,
      valAxisLabelColor: COLORS.steel,
      valAxisLabelFontFace: FONT,
      valAxisLineColor: COLORS.line,
      valAxisMinVal: lowest < 0 ? lowest - labelRoom : 0,
      valAxisMaxVal: highest > 0 ? highest + labelRoom : labelRoom,
      valGridLine: { style: 'none' },
      showValue: true,
      dataLabelPosition: 'outEnd',
      dataLabelColor: COLORS.ink,
      dataLabelFontFace: FONT,
      dataLabelFontSize: largest >= 100_000 ? 8.5 : 9,
      dataLabelFontBold: true,
      dataLabelFormatCode: labelFormat(largest),
      altText: `Bar chart of the change in weekly gross profit per SKU at ${discountPct}% off`,
    },
  );

  const limited =
    all.length > shown.length
      ? `Showing the ${shown.length} biggest changes of ${all.length} SKUs. `
      : '';
  const red = shown.some((sku) => sku.isPastBreakEven)
    ? 'Red break-even: this discount is already past it. '
    : '';
  addTableNote(slide, `${limited}${red}Best discount leaves out the limits used on slide 6.`);
}
