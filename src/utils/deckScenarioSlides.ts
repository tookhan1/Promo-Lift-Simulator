/**
 * The three planning slides of the PowerPoint export:
 *   6. Optimizer: one discount for everything vs. the best discount per SKU
 *   7. Quick scenarios, the current run and the optimized mix side by side
 *   8. Saved scenarios (only when there are some)
 */

import type PptxGenJS from 'pptxgenjs';
import { SIMULATION_PRESETS, type SKU } from '../data/skus.ts';
import {
  addKpiCards,
  addTableNote,
  applyContentChrome,
  COLORS,
  FONT,
  headerCells,
  rowCells,
  signColor,
  TABLE_STYLE,
} from './deckTheme.ts';
import {
  type OptimizationConstraints,
  type OptimizationPortfolioResult,
  type SavedScenario,
} from './optimizer.ts';
import {
  calculateSkuRow,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
  summarizePortfolio,
  type PortfolioSummary,
} from './promoMath.ts';

const MAX_OPTIMIZER_ROWS = 7;
const MAX_SAVED_ROWS = 9;

export interface PlanningSlideContext {
  pptx: PptxGenJS;
  totalSlides: number;
  dateStamp: string;
  filteredSkus: SKU[];
  summary: PortfolioSummary;
  retailerLabel: string;
  discountPct: number;
  constraints: OptimizationConstraints;
  optimization: OptimizationPortfolioResult;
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
    ctx.totalSlides,
    ctx.dateStamp
  );

  addKpiCards(
    slide,
    [
      {
        label: 'Optimized Net Profit',
        value: formatSignedCurrency(optimizedSummary.netIncrementalProfit),
        sub: `${formatSignedCurrency(discountGain)} from better discounts`,
        accent: signColor(optimizedSummary.netIncrementalProfit, COLORS.textPrimary),
      },
      {
        label: 'Optimized Gross Revenue',
        value: formatCurrency(optimizedSummary.promoRevenue),
        sub: `${formatSignedCurrency(optimizedSummary.promoRevenue - summary.promoRevenue)} vs current`,
        accent: COLORS.textPrimary,
      },
      {
        label: 'Weighted Avg Discount',
        value: `${optimization.weightedAvgDiscountPct}%`,
        sub: `Margin ${formatPercent(optimizedSummary.promoMarginPct)} · ${optimization.constrainedSkuCount} constrained`,
        accent: COLORS.sky,
      },
      {
        label: 'Optimized ROI on Total Cost',
        value: formatRoi(optimizedSummary.totalRoiPct),
        sub: `Spend ${formatCurrency(optimizedSummary.tradeSpend)} / cap ${formatCurrency(constraints.budgetCap)}`,
        accent: signColor(optimizedSummary.totalRoiPct ?? 0, COLORS.textSecondary),
      },
    ],
    1.26,
    1.12
  );

  const tableRows: PptxGenJS.TableRow[] = [
    headerCells(
      ['SKU', 'Retailer', '>Elasticity', '>Current %', '>Optimal %', '>Gross Margin %', '>GP Lift $', 'Binding Constraint'],
      7.8
    ),
    ...skuResults.slice(0, MAX_OPTIMIZER_ROWS).map((res, idx) => {
      const { text, num } = rowCells(idx);
      const margin = res.optimalRow.promoMarginPctBeforeSpend;
      return [
        text(res.sku.name, COLORS.textPrimary),
        text(res.sku.retailer),
        num(`${res.sku.liftMultiplier.toFixed(1)}x`),
        num(`${discountPct}%`, COLORS.textMuted),
        num(`${res.optimalDiscountPct}%`, COLORS.sky, { bold: true }),
        num(formatPercent(margin), margin < constraints.marginFloorPct ? COLORS.amber : COLORS.textPrimary),
        num(formatSignedCurrency(res.profitGainVsCurrent), signColor(Math.round(res.profitGainVsCurrent))),
        text(res.bindingConstraint),
      ];
    }),
  ];
  slide.addTable(tableRows, {
    ...TABLE_STYLE,
    y: 2.56,
    colW: [2.25, 0.85, 0.72, 0.76, 0.78, 1.02, 0.97, 1.55],
    rowH: 0.29,
    fontSize: 8.1,
    margin: [3, 5, 3, 5],
  });

  const shown =
    skuResults.length > MAX_OPTIMIZER_ROWS
      ? `Showing ${MAX_OPTIMIZER_ROWS} of ${skuResults.length} SKUs. `
      : '';
  if (spendSaved > 0) {
    addTableNote(
      slide,
      `${shown}Holding trade spend to the ${formatCurrency(constraints.budgetCap)} cap also saves ${formatCurrency(spendSaved)}. That is not a discount gain, and this model does not link spend to lift.`,
      COLORS.amber
    );
  } else {
    addTableNote(
      slide,
      `${shown}Solver searches 0%–${constraints.maxDiscountPct}% in 1% steps per SKU for the highest weekly gross profit above the ${constraints.marginFloorPct}% margin floor.`
    );
  }
}

interface BenchmarkRow {
  label: string;
  shortLabel: string;
  discount: string;
  summary: PortfolioSummary;
  highlight?: 'current' | 'optimal';
}

export function addBenchmarkSlide(ctx: PlanningSlideContext, matchesPreset: boolean): void {
  const { pptx, filteredSkus, discountPct, optimization } = ctx;
  const slide = pptx.addSlide();

  applyContentChrome(
    slide,
    'Scenario Benchmarks: Net Profit Comparison',
    `Built-in quick scenarios, current run (${discountPct}%) and optimized mix on ${ctx.retailerLabel} (${filteredSkus.length} SKUs)`,
    7,
    ctx.totalSlides,
    ctx.dateStamp
  );

  const benchmarks: BenchmarkRow[] = SIMULATION_PRESETS.map((preset) => ({
    label: preset.label,
    shortLabel: preset.label.replace('Deep Discount ', ''),
    discount: `${preset.discountPct}%`,
    summary: summarizePortfolio(
      filteredSkus.map((sku) => calculateSkuRow(sku, preset.discountPct)),
      preset.tradeSpend
    ),
  }));
  if (!matchesPreset) {
    benchmarks.push({
      label: 'Current Run (Custom)',
      shortLabel: 'Current',
      discount: `${discountPct}%`,
      summary: ctx.summary,
      highlight: 'current',
    });
  }
  benchmarks.push({
    label: 'Optimized Mix (Live)',
    shortLabel: 'Optimized Mix',
    discount: `Avg ${optimization.weightedAvgDiscountPct}%`,
    summary: optimization.optimizedSummary,
    highlight: 'optimal',
  });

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
      chartColors: [COLORS.sky],
      showLegend: false,
      catAxisLabelPos: 'low', // Keeps names clear of bars that go below zero
      catAxisLabelColor: COLORS.textSecondary,
      catAxisLabelFontFace: FONT,
      catAxisLabelFontSize: 8.8,
      valAxisLabelColor: COLORS.textMuted,
      valAxisLabelFontFace: FONT,
      valAxisLabelFontSize: 8,
      valAxisLabelFormatCode: '$#,##0;-$#,##0;$0',
      valGridLine: { color: COLORS.border, size: 0.5 },
      catGridLine: { style: 'none' },
      chartArea: { fill: { color: COLORS.surface }, border: { color: COLORS.border, pt: 0.75 } },
      plotArea: { fill: { color: COLORS.surface } },
      showValue: true,
      dataLabelColor: COLORS.textPrimary,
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
      const isOptimal = b.highlight === 'optimal';
      const { text, num } = rowCells(idx, isOptimal ? '0C2438' : undefined);
      const s = b.summary;
      return [
        text(b.label, isOptimal ? COLORS.sky : COLORS.textPrimary, { bold: b.highlight !== undefined }),
        num(b.discount),
        num(formatCurrency(s.tradeSpend)),
        num(formatSignedInteger(s.incrementalUnits)),
        num(formatCurrency(s.promoRevenue), COLORS.textPrimary),
        num(formatPercent(s.promoMarginPct), s.promoMarginPct < 0 ? COLORS.rose : COLORS.textSecondary),
        num(formatSignedCurrency(s.netIncrementalProfit), signColor(s.netIncrementalProfit), {
          bold: isOptimal,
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
  ctx: Pick<PlanningSlideContext, 'pptx' | 'totalSlides' | 'dateStamp'>,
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
    ctx.totalSlides,
    ctx.dateStamp
  );

  const tableRows: PptxGenJS.TableRow[] = [
    headerCells(
      ['Scenario', 'Mode', 'Scope', '>Discount', '>Spend', '>Inc. Units', '>Promo Revenue', '>Net Margin %', '>Net Profit', '>ROI Total Cost'],
      7.4
    ),
    ...savedScenarios.slice(0, MAX_SAVED_ROWS).map((sc, idx) => {
      const isBest = sc.id === best.id;
      const { text, num } = rowCells(idx, isBest ? '0B2721' : undefined);
      return [
        text(sc.name, isBest ? COLORS.emerald : COLORS.textPrimary, { bold: isBest }),
        text(sc.mode),
        text(sc.retailerLabel),
        num(sc.discountLabel, COLORS.sky),
        num(formatCurrency(sc.tradeSpend)),
        num(formatSignedInteger(sc.incrementalUnits)),
        num(formatCurrency(sc.promoRevenue), COLORS.textPrimary),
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
      `Showing ${MAX_SAVED_ROWS} of ${savedScenarios.length} saved scenarios. Use Export CSV in the Optimizer & scenarios tab for all of them.`
    );
  }
}
