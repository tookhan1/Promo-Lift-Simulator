/**
 * ============================================================================
 * MULTI-SKU OPTIMIZATION SOLVER: src/utils/optimizer.ts
 * ============================================================================
 * Excel / Python Analogy:
 *   - Think of this as Excel Solver or Python `scipy.optimize` running locally
 *     in under a millisecond.
 *   - For every SKU, it searches discrete discounts from 0% up to
 *     `maxDiscountPct` (in 1% steps) to find the exact discount that maximizes
 *     weekly gross profit WITHOUT violating your `marginFloorPct` constraint.
 *   - At the portfolio level, it compares the active Trade Spend against your
 *     `budgetCap` so you can immediately spot budget overages and profit gains
 *     versus a uniform discount across all SKUs.
 */

import { SIMULATION_PRESETS, type SKU } from '../data/skus.ts';
import {
  calculateSkuRow,
  summarizePortfolio,
  type PortfolioSummary,
  type SkuSimulationRow,
} from './promoMath.ts';

/** Solver constraint inputs (like Solver "Subject to the Constraints" rules) */
export interface OptimizationConstraints {
  /** Minimum allowable SKU gross margin % before fixed trade spend (0..65) */
  marginFloorPct: number;
  /** Maximum allowable discount depth % for any single SKU (0..40) */
  maxDiscountPct: number;
  /** Maximum portfolio fixed trade spend allowed ($) */
  budgetCap: number;
}

export interface ConstraintPreset {
  id: string;
  label: string;
  summary: string;
  constraints: OptimizationConstraints;
}

export const CONSTRAINT_PRESETS: ConstraintPreset[] = [
  {
    id: 'profit-max',
    label: 'Profit Max',
    summary: 'Balanced margin floor (45%) & $3,000 budget cap',
    constraints: { marginFloorPct: 45, maxDiscountPct: 30, budgetCap: 3000 },
  },
  {
    id: 'margin-guard',
    label: 'Margin Protection',
    summary: 'Strict 52% floor & max 20% discount to guard profit',
    constraints: { marginFloorPct: 52, maxDiscountPct: 20, budgetCap: 2000 },
  },
  {
    id: 'volume-push',
    label: 'Volume Growth',
    summary: 'Relaxed 38% floor, up to 40% off & $6,500 budget',
    constraints: { marginFloorPct: 38, maxDiscountPct: 40, budgetCap: 6500 },
  },
  {
    id: 'low-spend',
    label: 'Tight Budget',
    summary: 'Conservative 50% floor, 15% cap & $1,000 budget',
    constraints: { marginFloorPct: 50, maxDiscountPct: 15, budgetCap: 1000 },
  },
];

export type BindingConstraint =
  | 'Profit Peak'
  | 'Margin Floor'
  | 'Discount Cap'
  | 'Hold EDLP (0%)'
  | 'Below Floor @ 0%';

/** Plain words for why the optimizer stopped at a discount */
export const SET_BY_LABELS: Record<BindingConstraint, string> = {
  'Profit Peak': 'Its own best',
  'Margin Floor': 'Margin limit',
  'Discount Cap': 'Discount limit',
  'Hold EDLP (0%)': 'No discount helps',
  'Below Floor @ 0%': 'Under margin limit already',
};

export interface OptimizedSkuResult {
  sku: SKU;
  currentRow: SkuSimulationRow;
  optimalRow: SkuSimulationRow;
  optimalDiscountPct: number;
  /** Profit change vs the current uniform discount (before fixed trade spend) */
  profitGainVsCurrent: number;
  /** Exact reason the solver stopped at this discount */
  bindingConstraint: BindingConstraint;
  /** Unconstrained profit-maximizing discount % (0..40) for comparison */
  unconstrainedOptimalPct: number;
}

export interface OptimizationPortfolioResult {
  skuResults: OptimizedSkuResult[];
  /** Totals using the current uniform discount & current trade spend */
  currentSummary: PortfolioSummary;
  /** Totals using optimal per-SKU discounts & trade spend capped at budgetCap */
  optimizedSummary: PortfolioSummary;
  /** Revenue-weighted average optimal discount % (rounded to integer for slider) */
  weightedAvgDiscountPct: number;
  /** Net incremental profit gain: optimized (capped spend) minus current */
  netProfitGain: number;
  /** Part of the gain that comes from better discounts */
  discountGain: number;
  /** Part of the gain that only comes from the budget cap lowering trade spend */
  spendSaved: number;
  /** True when active tradeSpend exceeds constraints.budgetCap */
  exceedsBudgetCap: boolean;
  budgetOverage: number;
  /** How many SKUs were constrained by Margin Floor or Discount Cap */
  constrainedSkuCount: number;
}

/** A user-saved snapshot stored in localStorage for side-by-side comparison */
export interface SavedScenario {
  id: string;
  name: string;
  createdAt: string; // ISO YYYY-MM-DD
  mode: 'Uniform' | 'Optimized Mix';
  retailerLabel: string;
  discountLabel: string; // e.g., "15%" or "Mix (avg 14%)"
  discountPctNumeric: number; // Applied back to slider when clicking "Load"
  tradeSpend: number;
  skuCount: number;
  incrementalUnits: number;
  promoRevenue: number;
  promoMarginPct: number;
  netIncrementalProfit: number;
  /** ROI on fixed trade spend only */
  roiPct: number | null;
  /** ROI on markdown + fixed spend. Missing on scenarios saved by older versions */
  totalRoiPct?: number | null;
}

/**
 * Evaluates a single SKU across 0%..40% discount in 1% increments to find:
 *   1. Unconstrained profit-maximizing discount %
 *   2. Best feasible discount % respecting marginFloorPct & maxDiscountPct
 *   3. Exact binding constraint label explaining why the solver picked it
 */
function solveSingleSku(
  sku: SKU,
  currentDiscountPct: number,
  constraints: OptimizationConstraints
): OptimizedSkuResult {
  const currentRow = calculateSkuRow(sku, currentDiscountPct);
  const maxAllowed = Math.max(0, Math.min(40, Math.round(constraints.maxDiscountPct)));

  // Step 1: find unconstrained peak across full 0%..40% range
  let unconstrainedBest = calculateSkuRow(sku, 0);
  for (let d = 1; d <= 40; d += 1) {
    const candidate = calculateSkuRow(sku, d);
    if (candidate.promoGrossProfitBeforeSpend > unconstrainedBest.promoGrossProfitBeforeSpend) {
      unconstrainedBest = candidate;
    }
  }

  // Step 2: check if even 0% discount falls below the margin floor
  const baseRow = calculateSkuRow(sku, 0);
  if (baseRow.promoMarginPctBeforeSpend < constraints.marginFloorPct) {
    return {
      sku,
      currentRow,
      optimalRow: baseRow,
      optimalDiscountPct: 0,
      profitGainVsCurrent:
        baseRow.promoGrossProfitBeforeSpend - currentRow.promoGrossProfitBeforeSpend,
      bindingConstraint: 'Below Floor @ 0%',
      unconstrainedOptimalPct: unconstrainedBest.appliedDiscountPct,
    };
  }

  // Step 3: grid-search feasible discounts satisfying BOTH margin floor & max cap
  let bestRow = baseRow;
  for (let d = 1; d <= maxAllowed; d += 1) {
    const candidate = calculateSkuRow(sku, d);
    if (candidate.promoMarginPctBeforeSpend < constraints.marginFloorPct) {
      continue; // Violates minimum gross margin floor
    }
    if (candidate.promoGrossProfitBeforeSpend > bestRow.promoGrossProfitBeforeSpend) {
      bestRow = candidate;
    }
  }

  // Step 4: identify the binding constraint transparently
  let bindingConstraint: BindingConstraint = 'Profit Peak';
  if (bestRow.appliedDiscountPct === unconstrainedBest.appliedDiscountPct) {
    bindingConstraint = bestRow.appliedDiscountPct === 0 ? 'Hold EDLP (0%)' : 'Profit Peak';
  } else if (bestRow.appliedDiscountPct === maxAllowed && maxAllowed < unconstrainedBest.appliedDiscountPct) {
    bindingConstraint = 'Discount Cap';
  } else {
    // Next 1% step up would violate margin floor
    bindingConstraint = 'Margin Floor';
  }

  return {
    sku,
    currentRow,
    optimalRow: bestRow,
    optimalDiscountPct: bestRow.appliedDiscountPct,
    profitGainVsCurrent:
      bestRow.promoGrossProfitBeforeSpend - currentRow.promoGrossProfitBeforeSpend,
    bindingConstraint,
    unconstrainedOptimalPct: unconstrainedBest.appliedDiscountPct,
  };
}

/**
 * Runs the constrained Multi-SKU optimization solver across all active SKUs.
 */
export function runMultiSkuOptimization(
  skus: SKU[],
  currentDiscountPct: number,
  currentTradeSpend: number,
  constraints: OptimizationConstraints
): OptimizationPortfolioResult {
  const skuResults = skus.map((sku) =>
    solveSingleSku(sku, currentDiscountPct, constraints)
  );

  const currentRows = skuResults.map((r) => r.currentRow);
  const optimalRows = skuResults.map((r) => r.optimalRow);

  const exceedsBudgetCap = currentTradeSpend > constraints.budgetCap;
  const budgetOverage = Math.max(0, currentTradeSpend - constraints.budgetCap);
  const effectiveOptimizedSpend = Math.min(currentTradeSpend, constraints.budgetCap);

  const currentSummary = summarizePortfolio(currentRows, currentTradeSpend);
  const optimizedSummary = summarizePortfolio(optimalRows, effectiveOptimizedSpend);

  // Baseline-revenue-weighted average optimal discount % for applying back to the slider
  const totalBaseRev = optimalRows.reduce((s, r) => s + r.baselineRevenue, 0);
  const weightedAvgDiscountPct =
    totalBaseRev > 0
      ? Math.round(
          skuResults.reduce(
            (s, r) => s + r.optimalDiscountPct * r.optimalRow.baselineRevenue,
            0
          ) / totalBaseRev
        )
      : 0;

  const constrainedSkuCount = skuResults.filter(
    (r) =>
      r.bindingConstraint === 'Margin Floor' ||
      r.bindingConstraint === 'Discount Cap' ||
      r.bindingConstraint === 'Below Floor @ 0%'
  ).length;

  // Trade spend does not change lift in this model, so a lower cap always "saves" money.
  // Keep that apart, so spending less is never credited to better discounts.
  const netProfitGain =
    optimizedSummary.netIncrementalProfit - currentSummary.netIncrementalProfit;
  const spendSaved = currentTradeSpend - effectiveOptimizedSpend;

  return {
    skuResults,
    currentSummary,
    optimizedSummary,
    weightedAvgDiscountPct,
    netProfitGain,
    discountGain: netProfitGain - spendSaved,
    spendSaved,
    exceedsBudgetCap,
    budgetOverage,
    constrainedSkuCount,
  };
}

export interface ScenarioBenchmark {
  label: string;
  kind: 'quick' | 'current' | 'optimal';
  discountPct: number;
  summary: PortfolioSummary;
}

/** The quick scenarios, the current run when it is not one of them, and the best mix */
export function buildScenarioBenchmarks(
  skus: SKU[],
  current: { discountPct: number; summary: PortfolioSummary },
  optimization: OptimizationPortfolioResult
): ScenarioBenchmark[] {
  const benchmarks: ScenarioBenchmark[] = SIMULATION_PRESETS.map((preset) => ({
    label: preset.label,
    kind: 'quick',
    discountPct: preset.discountPct,
    summary: summarizePortfolio(
      skus.map((sku) => calculateSkuRow(sku, preset.discountPct)),
      preset.tradeSpend
    ),
  }));
  const isQuickScenario = SIMULATION_PRESETS.some(
    (preset) =>
      preset.discountPct === current.discountPct &&
      preset.tradeSpend === current.summary.tradeSpend
  );
  if (!isQuickScenario) benchmarks.push({ label: 'Current run', kind: 'current', ...current });
  benchmarks.push({
    label: 'Optimized Mix',
    kind: 'optimal',
    discountPct: optimization.weightedAvgDiscountPct,
    summary: optimization.optimizedSummary,
  });
  return benchmarks;
}
