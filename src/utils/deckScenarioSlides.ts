/**
 * The three planning slides of the PowerPoint export:
 *   6. Optimizer: one discount for everything vs. the best discount per SKU
 *   7. Quick scenarios, the current run and the optimized mix side by side
 *   8. Saved scenarios (only when there are some)
 */

import type PptxGenJS from 'pptxgenjs';
import { type SKU } from '../data/skus.ts';
import { getNiceTicks } from './chartScale.ts';
import {
  addKpiCards,
  addTableNote,
  applyContentChrome,
  COLORS,
  type DeckInfo,
  FONT,
  headerCells,
  rowCells,
  signColor,
  TABLE_STYLE,
} from './deckTheme.ts';
import {
  buildScenarioBenchmarks,
  type OptimizationConstraints,
  type OptimizationPortfolioResult,
  type SavedScenario,
} from './optimizer.ts';
import {
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
  type PortfolioSummary,
} from './promoMath.ts';

const MAX_OPTIMIZER_ROWS = 7;
const MAX_SAVED_ROWS = 9;

export interface PlanningSlideContext extends DeckInfo {
  pptx: PptxGenJS;
  filteredSkus: SKU[];
  summary: PortfolioSummary;
  retailerLabel: string;
  discountPct: number;
  constraints: OptimizationConstraints;
  optimization: OptimizationPortfolioResult;
}

/** How many SKUs fit above the note. Long names take two lines, so their rows are higher */
function countRowsThatFit(skus: SKU[]): number {
  let room = 2.05; // Inches between the table header and the note
  const shown = skus.slice(0, MAX_OPTIMIZER_ROWS).findIndex((sku) => {
    room -= sku.name.length > 48 || sku.retailer.length > 17 ? 0.36 : 0.29;
    return room < 0;
  });
  return shown < 0 ? Math.min(skus.length, MAX_OPTIMIZER_ROWS) : shown;
}

const formatRoi = (roi: number | null | undefined) =>
  roi == null ? 'N/A' : formatSignedPercent(roi, 1);

export function addOptimizerSlide(ctx: PlanningSlideContext): void {
  const { pptx, constraints, optimization, summary, discountPct } = ctx;
  const { optimizedSummary, skuResults, discountGain, spendSaved } = optimization;
  const slide = pptx.addSlide();

  applyContentChrome(
    slide,
    'Multi-SKU Optimization: Uniform vs. Optimal Mix',
    `Constraints: ${constraints.marginFloorPct}% min margin floor · ${constraints.maxDiscountPct}% max discount cap · ${formatCurrency(constraints.budgetCap)} trade spend cap`,
    6,
    ctx
  );

  addKpiCards(
    slide,
    [
      {
        label: 'Optimized Net Profit',
        value: formatSignedCurrency(optimizedSummary.netIncrementalProfit),
        sub: `${formatSignedCurrency(discountGain)} from better discounts`,
        accent: signColor(optimizedSummary.netIncrementalProfit, COLORS.ink),
      },
      {
        label: 'Optimized Gross Revenue',
        value: formatCurrency(optimizedSummary.promoRevenue),
        sub: `${formatSignedCurrency(optimizedSummary.promoRevenue - summary.promoRevenue)} vs current`,
        accent: COLORS.ink,
      },
      {
        label: 'Weighted Avg Discount',
        value: `${optimization.weightedAvgDiscountPct}%`,
        sub: `Margin ${formatPercent(optimizedSummary.promoMarginPct)} · ${optimization.constrainedSkuCount} constrained`,
        accent: COLORS.ink,
      },
      {
        label: 'Optimized ROI on Total Cost',
        value: formatRoi(optimizedSummary.totalRoiPct),
        sub: `Spend ${formatCurrency(optimizedSummary.tradeSpend)} / cap ${formatCurrency(constraints.budgetCap)}`,
        accent: signColor(optimizedSummary.totalRoiPct ?? 0, COLORS.steel),
      },
    ],
    1.26,
    1.12
  );

  const rowCount = countRowsThatFit(skuResults.map((res) => res.sku));
  const tableRows: PptxGenJS.TableRow[] = [
    headerCells(
      ['SKU', 'Retailer', '>Elasticity', '>Current %', '>Optimal %', '>Gross Margin %', '>GP Lift $', 'Binding Constraint'],
      7.8
    ),
    ...skuResults.slice(0, rowCount).map((res, idx) => {
      const { text, num } = rowCells(idx);
      const margin = res.optimalRow.promoMarginPctBeforeSpend;
      return [
        text(res.sku.name, COLORS.ink),
        text(res.sku.retailer),
        num(`${res.sku.liftMultiplier.toFixed(1)}x`),
        num(`${discountPct}%`, COLORS.steel),
        num(`${res.optimalDiscountPct}%`, COLORS.ink, { bold: true }),
        num(formatPercent(margin), margin < constraints.marginFloorPct ? COLORS.caution : COLORS.ink),
        num(formatSignedCurrency(res.profitGainVsCurrent), signColor(Math.round(res.profitGainVsCurrent))),
        text(res.bindingConstraint),
      ];
    }),
  ];
  slide.addTable(tableRows, {
    ...TABLE_STYLE,
    y: 2.56,
    colW: [2.72, 1.1, 0.68, 0.7, 0.72, 0.98, 0.8, 1.2],
    rowH: 0.29,
    fontSize: 8.1,
    margin: [3, 5, 3, 5],
  });

  const shown =
    skuResults.length > rowCount
      ? `Showing ${rowCount} of ${skuResults.length} SKUs. `
      : '';
  if (spendSaved > 0) {
    addTableNote(
      slide,
      `${shown}Holding trade spend to the ${formatCurrency(constraints.budgetCap)} cap also saves ${formatCurrency(spendSaved)}. That is not a discount gain, and this model does not link spend to lift.`,
      COLORS.caution
    );
  } else {
    addTableNote(
      slide,
      `${shown}Solver searches 0%–${constraints.maxDiscountPct}% in 1% steps per SKU for the highest weekly gross profit above the ${constraints.marginFloorPct}% margin floor.`
    );
  }
}

export function addBenchmarkSlide(ctx: PlanningSlideContext): void {
  const { pptx, filteredSkus, discountPct, optimization, summary } = ctx;
  const slide = pptx.addSlide();

  applyContentChrome(
    slide,
    'Scenario Benchmarks: Net Profit Comparison',
    `Built-in quick scenarios, current run (${discountPct}%) and optimized mix on ${ctx.retailerLabel} (${filteredSkus.length} SKUs)`,
    7,
    ctx
  );

  const names = {
    current: { label: 'Current Run (Custom)', shortLabel: 'Current' },
    optimal: { label: 'Optimized Mix (Live)', shortLabel: 'Optimized Mix' },
  };
  const benchmarks = buildScenarioBenchmarks(
    filteredSkus,
    { discountPct, summary },
    optimization
  ).map((b) => ({
    ...b,
    ...(b.kind === 'quick'
      ? { shortLabel: b.label.replace('Deep Discount ', '') }
      : names[b.kind]),
    discount: `${b.kind === 'optimal' ? 'Avg ' : ''}${b.discountPct}%`,
    // The promo being tested, also when it is one of the quick scenarios
    isTested:
      b.kind !== 'optimal' &&
      b.discountPct === discountPct &&
      b.summary.tradeSpend === summary.tradeSpend,
  }));

  // Room past the longest bars, so their values never touch the scenario names
  const profits = benchmarks.map((b) => b.summary.netIncrementalProfit);
  const ticks = getNiceTicks(Math.min(...profits, 0) * 1.25, Math.max(...profits, 0) * 1.25, 5);

  slide.addChart(
    pptx.ChartType.bar,
    [
      {
        name: 'Net Incremental Profit ($)',
        labels: benchmarks.map((b) => b.shortLabel),
        values: benchmarks.map((b) => Math.round(b.summary.netIncrementalProfit)),
      },
    ],
    {
      x: 0.55,
      y: 1.2,
      w: 8.9,
      h: 1.8,
      barDir: 'col',
      chartColors: benchmarks.map((b) =>
        b.isTested ? COLORS.tag : b.kind === 'optimal' ? COLORS.ink : COLORS.baseline
      ),
      catAxisLineColor: COLORS.baseline,
      valAxisLineColor: COLORS.line,
      showLegend: false,
      catAxisLabelPos: 'low', // Keeps names clear of bars that go below zero
      catAxisLabelColor: COLORS.steel,
      catAxisLabelFontFace: FONT,
      catAxisLabelFontSize: 8.8,
      valAxisLabelColor: COLORS.steel,
      valAxisLabelFontFace: FONT,
      valAxisLabelFontSize: 8,
      valAxisLabelFormatCode: '$#,##0;-$#,##0;$0',
      valAxisMinVal: ticks[0],
      valAxisMaxVal: ticks[ticks.length - 1],
      valAxisMajorUnit: ticks[1] - ticks[0],
      valGridLine: { color: COLORS.line, size: 0.5 },
      catGridLine: { style: 'none' },
      chartArea: { fill: { color: COLORS.rail }, border: { color: COLORS.line, pt: 0.75 } },
      plotArea: { fill: { color: COLORS.rail } },
      showValue: true,
      dataLabelColor: COLORS.ink,
      dataLabelFontFace: FONT,
      dataLabelFontSize: 8,
      dataLabelFormatCode: '$#,##0;-$#,##0;$0',
    }
  );

  const tableRows: PptxGenJS.TableRow[] = [
    headerCells(
      ['Scenario', '>Discount', '>Trade Spend', '>Inc. Units', '>Promo Revenue', '>Net Margin %', '>Net Profit'],
      8
    ),
    ...benchmarks.map((b, idx) => {
      const isOptimal = b.kind === 'optimal';
      const { text, num } = rowCells(idx, b.isTested ? COLORS.tagWash : undefined);
      const s = b.summary;
      return [
        text(b.label, COLORS.ink, { bold: b.isTested || isOptimal }),
        num(b.discount),
        num(formatCurrency(s.tradeSpend)),
        num(formatSignedInteger(s.incrementalUnits)),
        num(formatCurrency(s.promoRevenue), COLORS.ink),
        num(formatPercent(s.promoMarginPct), s.promoMarginPct < 0 ? COLORS.loss : COLORS.ink),
        num(formatSignedCurrency(s.netIncrementalProfit), signColor(s.netIncrementalProfit), {
          bold: b.isTested || isOptimal,
        }),
      ];
    }),
  ];
  slide.addTable(tableRows, {
    ...TABLE_STYLE,
    y: 3.12,
    colW: [2.15, 1.05, 1.05, 0.95, 1.2, 1.15, 1.35],
    rowH: 0.28,
    fontSize: 8.2,
    margin: [3, 5, 3, 5],
  });
}

export function addSavedScenariosSlide(
  ctx: PlanningSlideContext,
  savedScenarios: SavedScenario[]
): void {
  const slide = ctx.pptx.addSlide();
  const best = savedScenarios.reduce((top, item) =>
    item.netIncrementalProfit > top.netIncrementalProfit ? item : top
  );

  applyContentChrome(
    slide,
    `Saved Scenarios Comparison (${savedScenarios.length})`,
    `Saved in the Optimizer & scenarios tab · Top profit run: ${best.name} (${formatSignedCurrency(best.netIncrementalProfit)})`,
    8,
    ctx
  );

  const tableRows: PptxGenJS.TableRow[] = [
    headerCells(
      ['Scenario', 'Mode', 'Scope', '>Discount', '>Spend', '>Inc. Units', '>Promo Revenue', '>Net Margin %', '>Net Profit', '>ROI Total Cost'],
      7.4
    ),
    ...savedScenarios.slice(0, MAX_SAVED_ROWS).map((sc, idx) => {
      const isBest = sc.id === best.id;
      const { text, num } = rowCells(idx, isBest ? COLORS.field : undefined);
      return [
        text(sc.name, isBest ? COLORS.gain : COLORS.ink, { bold: isBest }),
        text(sc.mode),
        text(sc.retailerLabel),
        num(sc.discountLabel, COLORS.ink),
        num(formatCurrency(sc.tradeSpend)),
        num(formatSignedInteger(sc.incrementalUnits)),
        num(formatCurrency(sc.promoRevenue), COLORS.ink),
        num(formatPercent(sc.promoMarginPct)),
        num(formatSignedCurrency(sc.netIncrementalProfit), signColor(sc.netIncrementalProfit), {
          bold: isBest,
        }),
        num(formatRoi(sc.totalRoiPct), signColor(sc.totalRoiPct ?? 0)),
      ];
    }),
  ];
  slide.addTable(tableRows, {
    ...TABLE_STYLE,
    y: 1.32,
    colW: [1.75, 0.78, 0.78, 0.76, 0.66, 0.68, 0.9, 0.84, 0.82, 0.93],
    rowH: 0.34,
    fontSize: 7.7,
    margin: [3, 4, 3, 4],
  });

  if (savedScenarios.length > MAX_SAVED_ROWS) {
    addTableNote(
      slide,
      `Showing ${MAX_SAVED_ROWS} of ${savedScenarios.length} saved scenarios. The Scenarios tab of the Excel report has all of them.`
    );
  }
}
