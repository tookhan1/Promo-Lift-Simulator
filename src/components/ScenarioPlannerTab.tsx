/**
 * ============================================================================
 * SCENARIO PLANNING & OPTIMIZER TAB: src/components/ScenarioPlannerTab.tsx
 * ============================================================================
 * Dedicated workspace tab housing:
 *   1. Multi-SKU Optimization Solver (constrained per-SKU discount finder)
 *   2. Current Uniform vs. Optimized Mix KPI comparison + visual profit chart
 *   3. Saved Scenario Comparison table (persisted locally in `localStorage`)
 */

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  Download,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { skuRowKey, type SKU } from '../data/skus.ts';
import {
  buildScenariosCsv,
  CONSTRAINT_PRESETS,
  runMultiSkuOptimization,
  type OptimizationConstraints,
  type SavedScenario,
} from '../utils/optimizer.ts';
import {
  downloadCsvFile,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
} from '../utils/promoMath.ts';

interface ScenarioPlannerTabProps {
  skus: SKU[];
  retailerLabel: string;
  currentDiscountPct: number;
  currentTradeSpend: number;
  savedScenarios: SavedScenario[];
  onSaveScenario: (scenario: SavedScenario) => void;
  onDeleteScenario: (id: string) => void;
  onLoadScenario: (discountPct: number, tradeSpend: number) => void;
  onApplyOptimalToSimulator: (avgDiscountPct: number, tradeSpend: number) => void;
}

export function ScenarioPlannerTab({
  skus,
  retailerLabel,
  currentDiscountPct,
  currentTradeSpend,
  savedScenarios,
  onSaveScenario,
  onDeleteScenario,
  onLoadScenario,
  onApplyOptimalToSimulator,
}: ScenarioPlannerTabProps) {
  // Constraint input state (default: Profit Max balanced preset)
  const [constraints, setConstraints] = useState<OptimizationConstraints>(
    CONSTRAINT_PRESETS[0].constraints
  );
  const [scenarioName, setScenarioName] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const optimization = useMemo(
    () =>
      runMultiSkuOptimization(
        skus,
        currentDiscountPct,
        currentTradeSpend,
        constraints
      ),
    [skus, currentDiscountPct, currentTradeSpend, constraints]
  );

  const {
    skuResults,
    currentSummary,
    optimizedSummary,
    weightedAvgDiscountPct,
    netProfitGain,
    exceedsBudgetCap,
    budgetOverage,
    constrainedSkuCount,
  } = optimization;

  const flashNotice = (label: string) => {
    setSavedNotice(label);
    window.setTimeout(() => setSavedNotice(null), 1800);
  };

  const todayStamp = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const handleSaveCurrentRun = () => {
    const trimmed = scenarioName.trim();
    const name =
      trimmed || `${retailerLabel} · ${currentDiscountPct}% / ${formatCurrency(currentTradeSpend)}`;
    onSaveScenario({
      id: `sc-${Date.now()}`,
      name,
      createdAt: todayStamp(),
      mode: 'Uniform',
      retailerLabel,
      discountLabel: `${currentDiscountPct}%`,
      discountPctNumeric: currentDiscountPct,
      tradeSpend: currentTradeSpend,
      skuCount: currentSummary.skuCount,
      incrementalUnits: currentSummary.incrementalUnits,
      promoRevenue: currentSummary.promoRevenue,
      promoMarginPct: currentSummary.promoMarginPct,
      netIncrementalProfit: currentSummary.netIncrementalProfit,
      roiPct: currentSummary.roiPct,
      totalRoiPct: currentSummary.totalRoiPct,
    });
    setScenarioName('');
    flashNotice('Saved current run');
  };

  const handleSaveOptimizedRun = () => {
    const name = `Optimized Mix · ${constraints.marginFloorPct}% floor`;
    onSaveScenario({
      id: `opt-${Date.now()}`,
      name,
      createdAt: todayStamp(),
      mode: 'Optimized Mix',
      retailerLabel,
      discountLabel: `Mix (avg ${weightedAvgDiscountPct}%)`,
      discountPctNumeric: weightedAvgDiscountPct,
      tradeSpend: optimizedSummary.tradeSpend,
      skuCount: optimizedSummary.skuCount,
      incrementalUnits: optimizedSummary.incrementalUnits,
      promoRevenue: optimizedSummary.promoRevenue,
      promoMarginPct: optimizedSummary.promoMarginPct,
      netIncrementalProfit: optimizedSummary.netIncrementalProfit,
      roiPct: optimizedSummary.roiPct,
      totalRoiPct: optimizedSummary.totalRoiPct,
    });
    flashNotice('Saved optimized mix');
  };

  const handleExportScenariosCsv = () => {
    const liveCurrent: SavedScenario = {
      id: 'live-current',
      name: 'Current Simulator (Live)',
      createdAt: todayStamp(),
      mode: 'Uniform',
      retailerLabel,
      discountLabel: `${currentDiscountPct}%`,
      discountPctNumeric: currentDiscountPct,
      tradeSpend: currentTradeSpend,
      skuCount: currentSummary.skuCount,
      incrementalUnits: currentSummary.incrementalUnits,
      promoRevenue: currentSummary.promoRevenue,
      promoMarginPct: currentSummary.promoMarginPct,
      netIncrementalProfit: currentSummary.netIncrementalProfit,
      roiPct: currentSummary.roiPct,
      totalRoiPct: currentSummary.totalRoiPct,
    };
    const liveOptimized: SavedScenario = {
      id: 'live-optimized',
      name: `Optimized Mix (Live · ${constraints.marginFloorPct}% floor)`,
      createdAt: todayStamp(),
      mode: 'Optimized Mix',
      retailerLabel,
      discountLabel: `Mix (avg ${weightedAvgDiscountPct}%)`,
      discountPctNumeric: weightedAvgDiscountPct,
      tradeSpend: optimizedSummary.tradeSpend,
      skuCount: optimizedSummary.skuCount,
      incrementalUnits: optimizedSummary.incrementalUnits,
      promoRevenue: optimizedSummary.promoRevenue,
      promoMarginPct: optimizedSummary.promoMarginPct,
      netIncrementalProfit: optimizedSummary.netIncrementalProfit,
      roiPct: optimizedSummary.roiPct,
      totalRoiPct: optimizedSummary.totalRoiPct,
    };
    const allRows = [liveCurrent, liveOptimized, ...savedScenarios];
    downloadCsvFile(
      buildScenariosCsv(allRows),
      `CPG_Promo_Scenarios_Comparison_${todayStamp()}.csv`
    );
  };

  // Identify highest Net Profit among saved scenarios (for subtle "Best Profit" note)
  const bestProfitId = useMemo(() => {
    if (savedScenarios.length < 2) return null;
    return savedScenarios.reduce((best, item) =>
      item.netIncrementalProfit > best.netIncrementalProfit ? item : best
    ).id;
  }, [savedScenarios]);

  // Max SKU gross profit for horizontal comparison bars
  const maxSkuGp = useMemo(
    () =>
      Math.max(
        ...skuResults.flatMap((r) => [
          r.currentRow.promoGrossProfitBeforeSpend,
          r.optimalRow.promoGrossProfitBeforeSpend,
        ]),
        1
      ),
    [skuResults]
  );

  return (
    <div className="space-y-6">
      {/* 1. Solver Constraints Panel */}
      <section
        aria-label="Optimization constraints"
        className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-100 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <span>Multi-SKU Optimization Solver</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Finds the profit-maximizing discount % per SKU ({retailerLabel} · {skus.length}{' '}
              SKUs) subject to your margin floor, discount cap, and trade spend budget.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSaveOptimizedRun}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {savedNotice === 'Saved optimized mix' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {savedNotice === 'Saved optimized mix'
                  ? 'Saved to table'
                  : 'Save optimized run'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onApplyOptimalToSimulator(
                  weightedAvgDiscountPct,
                  optimizedSummary.tradeSpend
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Apply avg ({weightedAvgDiscountPct}%) to simulator</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 3 Constraint Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="opt-margin-floor"
                className="text-sm font-medium text-slate-200"
              >
                Min Margin Floor %
              </label>
              <span className="font-mono text-base font-semibold tabular-nums text-sky-400">
                {constraints.marginFloorPct}%
              </span>
            </div>
            <input
              id="opt-margin-floor"
              type="range"
              min={0}
              max={60}
              step={1}
              value={constraints.marginFloorPct}
              onChange={(e) =>
                setConstraints((prev) => ({
                  ...prev,
                  marginFloorPct: Number(e.target.value),
                }))
              }
              className="promo-slider"
            />
            <p className="text-[11px] text-slate-500">
              Prevents discounts that push SKU gross margin below this floor.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="opt-discount-cap"
                className="text-sm font-medium text-slate-200"
              >
                Max Discount Cap %
              </label>
              <span className="font-mono text-base font-semibold tabular-nums text-sky-400">
                {constraints.maxDiscountPct}%
              </span>
            </div>
            <input
              id="opt-discount-cap"
              type="range"
              min={0}
              max={40}
              step={1}
              value={constraints.maxDiscountPct}
              onChange={(e) =>
                setConstraints((prev) => ({
                  ...prev,
                  maxDiscountPct: Number(e.target.value),
                }))
              }
              className="promo-slider"
            />
            <p className="text-[11px] text-slate-500">
              Limits maximum shelf-price reduction on any single SKU.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="opt-budget-cap"
                className="text-sm font-medium text-slate-200"
              >
                Trade Spend Budget Cap
              </label>
              <span className="font-mono text-base font-semibold tabular-nums text-sky-400">
                {formatCurrency(constraints.budgetCap)}
              </span>
            </div>
            <input
              id="opt-budget-cap"
              type="range"
              min={0}
              max={15000}
              step={250}
              value={constraints.budgetCap}
              onChange={(e) =>
                setConstraints((prev) => ({
                  ...prev,
                  budgetCap: Number(e.target.value),
                }))
              }
              className="promo-slider"
            />
            <p
              className={`text-[11px] ${
                exceedsBudgetCap ? 'text-amber-400' : 'text-slate-500'
              }`}
            >
              {exceedsBudgetCap
                ? `Current spend exceeds cap by ${formatCurrency(budgetOverage)} (solver caps at ${formatCurrency(constraints.budgetCap)}).`
                : `Active spend (${formatCurrency(currentTradeSpend)}) is within budget.`}
            </p>
          </div>
        </div>

        {/* Preset Constraint Profiles */}
        <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-400 whitespace-nowrap">
            Constraint presets
          </span>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Optimization constraint presets">
            {CONSTRAINT_PRESETS.map((preset) => {
              const isActive =
                constraints.marginFloorPct === preset.constraints.marginFloorPct &&
                constraints.maxDiscountPct === preset.constraints.maxDiscountPct &&
                constraints.budgetCap === preset.constraints.budgetCap;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.summary}
                  aria-pressed={isActive}
                  onClick={() => setConstraints(preset.constraints)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                      : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span>{preset.label}</span>
                  <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                    {preset.constraints.marginFloorPct}% flr ·{' '}
                    {formatCurrency(preset.constraints.budgetCap)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Uniform vs. Optimized KPI Comparison Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-400">
            Optimized Net Incremental Profit
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              optimizedSummary.netIncrementalProfit >= 0
                ? 'text-emerald-400'
                : 'text-rose-400'
            }`}
          >
            {formatSignedCurrency(optimizedSummary.netIncrementalProfit)}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-400">
            <span className={netProfitGain >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {formatSignedCurrency(netProfitGain)}
            </span>
            <span className="mx-1.5 text-slate-600">·</span>
            <span>vs uniform {currentDiscountPct}%</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-400">
            Optimized Gross Revenue
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatCurrency(optimizedSummary.promoRevenue)}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-400">
            <span>
              {formatSignedCurrency(
                optimizedSummary.promoRevenue - currentSummary.promoRevenue
              )}
            </span>
            <span className="mx-1.5 text-slate-600">·</span>
            <span>vs {formatCurrency(currentSummary.promoRevenue)}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-400">
            Weighted Avg Optimal Discount
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-sky-400">
            {weightedAvgDiscountPct}%
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-400">
            <span>Margin {formatPercent(optimizedSummary.promoMarginPct)}</span>
            <span className="mx-1.5 text-slate-600">·</span>
            <span>{constrainedSkuCount} constrained</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-400">Optimized ROI on Total Cost</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              optimizedSummary.totalRoiPct === null
                ? 'text-slate-300'
                : optimizedSummary.totalRoiPct >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
            }`}
          >
            {optimizedSummary.totalRoiPct === null
              ? 'N/A'
              : formatSignedPercent(optimizedSummary.totalRoiPct, 1)}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-400">
            <span>Spend {formatCurrency(optimizedSummary.tradeSpend)}</span>
            <span className="mx-1.5 text-slate-600">·</span>
            <span>Cap {formatCurrency(constraints.budgetCap)}</span>
          </div>
        </div>
      </section>

      {/* 3. Visual Profit Comparison & Per-SKU Optimal Table */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-slate-100">
              Recommended Discount % per SKU
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Compares your current uniform {currentDiscountPct}% discount against the
              solver&apos;s profit-maximizing mix.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-600" aria-hidden="true" />
              Current GP
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-400" aria-hidden="true" />
              Optimal GP
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-950/60 border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="py-3 px-4 text-left font-medium whitespace-nowrap">SKU</th>
                <th className="py-3 px-4 text-left font-medium whitespace-nowrap">
                  Retailer
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Elast.
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Current %
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Optimal %
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Margin %
                </th>
                <th className="py-3 px-4 text-left font-medium whitespace-nowrap w-44">
                  Gross Profit (vs Current)
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  GP Lift $
                </th>
                <th className="py-3 px-4 text-left font-medium whitespace-nowrap">
                  Constraint
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {skuResults.map((res) => {
                const curPct = Math.max(
                  0,
                  (res.currentRow.promoGrossProfitBeforeSpend / maxSkuGp) * 100
                );
                const optPct = Math.max(
                  0,
                  (res.optimalRow.promoGrossProfitBeforeSpend / maxSkuGp) * 100
                );

                return (
                  <tr
                    key={skuRowKey(res.sku)}
                    className="hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-100">{res.sku.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {res.sku.id}
                        <span className="mx-1.5 text-slate-600">·</span>
                        Unconstrained peak {res.unconstrainedOptimalPct}%
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {res.sku.retailer}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {res.sku.liftMultiplier.toFixed(1)}x
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {currentDiscountPct}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-sky-300 whitespace-nowrap">
                      {res.optimalDiscountPct}%
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                        res.optimalRow.promoMarginPctBeforeSpend <
                        constraints.marginFloorPct
                          ? 'text-amber-400'
                          : 'text-slate-100'
                      }`}
                    >
                      {formatPercent(res.optimalRow.promoMarginPctBeforeSpend)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="space-y-1.5 min-w-[140px]">
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-slate-500 rounded-full transition-all duration-200"
                            style={{ width: `${curPct}%` }}
                          />
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-sky-400 rounded-full transition-all duration-200"
                            style={{ width: `${optPct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                        res.profitGainVsCurrent > 0
                          ? 'text-emerald-400'
                          : res.profitGainVsCurrent < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {formatSignedCurrency(res.profitGainVsCurrent)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {res.bindingConstraint}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Saved Scenario Comparison Table */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-slate-100">
              Scenario Comparison ({savedScenarios.length} saved)
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Save multiple runs to compare net profit, margin, and ROI side by side.
              Saved scenarios persist locally in your browser.
            </p>
          </div>

          {/* Save current run input + export */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="text"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveCurrentRun();
              }}
              placeholder="Name current run (optional)..."
              aria-label="Scenario name"
              className="h-9 px-3 w-56 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
            />
            <button
              type="button"
              onClick={handleSaveCurrentRun}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg border border-sky-400/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 hover:text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              {savedNotice === 'Saved current run' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {savedNotice === 'Saved current run' ? 'Saved' : 'Save current run'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleExportScenariosCsv}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-950/60 border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="py-3 px-4 text-left font-medium whitespace-nowrap">
                  Scenario
                </th>
                <th className="py-3 px-4 text-left font-medium whitespace-nowrap">
                  Scope
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Discount
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Spend
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Inc. Units
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Promo Rev
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Margin %
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Net Profit
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  ROI on Total Cost
                </th>
                <th className="py-3 px-4 text-right font-medium whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {savedScenarios.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-8 px-4 text-center text-xs text-slate-400"
                  >
                    No saved scenarios yet. Save the current simulator run or the
                    optimized mix above to compare strategies side by side.
                  </td>
                </tr>
              ) : (
                savedScenarios.map((sc) => {
                  const isBestProfit = sc.id === bestProfitId;
                  return (
                    <tr
                      key={sc.id}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-100">{sc.name}</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {sc.mode}
                          <span className="mx-1.5 text-slate-600">·</span>
                          {sc.createdAt}
                          {isBestProfit && (
                            <>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span className="text-emerald-400">Best profit</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300 text-xs whitespace-nowrap">
                        {sc.retailerLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-300 whitespace-nowrap">
                        {sc.discountLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {formatCurrency(sc.tradeSpend)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                        {formatSignedInteger(sc.incrementalUnits)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                        {formatCurrency(sc.promoRevenue)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {formatPercent(sc.promoMarginPct)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          sc.netIncrementalProfit >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {formatSignedCurrency(sc.netIncrementalProfit)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          sc.totalRoiPct == null
                            ? 'text-slate-400'
                            : sc.totalRoiPct >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                        }`}
                      >
                        {sc.totalRoiPct == null
                          ? 'N/A'
                          : formatSignedPercent(sc.totalRoiPct, 1)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onLoadScenario(sc.discountPctNumeric, sc.tradeSpend)
                            }
                            className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteScenario(sc.id)}
                            aria-label={`Delete ${sc.name}`}
                            className="p-1 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
