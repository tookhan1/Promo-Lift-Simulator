/**
 * ============================================================================
 * SCENARIO PLANNING & OPTIMIZER TAB: src/components/ScenarioPlannerTab.tsx
 * ============================================================================
 * Dedicated workspace tab housing:
 *   1. Multi-SKU Optimization Solver (constrained per-SKU discount finder)
 *   2. Current Uniform vs. Optimized Mix KPI comparison + visual profit chart
 *   3. Saved Scenario Comparison table (persisted locally in `localStorage`)
 */

import { type ReactNode, useMemo, useState } from 'react';
import { BookmarkPlus, Check, Download, Trash2 } from 'lucide-react';
import { skuRowKey, type SKU } from '../data/skus.ts';
import {
  buildScenariosCsv,
  CONSTRAINT_PRESETS,
  runMultiSkuOptimization,
  type BindingConstraint,
  type OptimizationConstraints,
  type SavedScenario,
} from '../utils/optimizer.ts';
import {
  downloadCsvFile,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatInteger,
  formatSignedPercent,
} from '../utils/promoMath.ts';
import { Button, CompareTable, PresetList, RangeField, SectionHeading } from './ui.tsx';

/** Plain words for why the optimizer stopped at a discount */
const SET_BY_LABELS: Record<BindingConstraint, string> = {
  'Profit Peak': 'Its own best',
  'Margin Floor': 'Margin limit',
  'Discount Cap': 'Discount limit',
  'Hold EDLP (0%)': 'No discount helps',
  'Below Floor @ 0%': 'Under margin limit already',
};

interface ScenarioPlannerTabProps {
  skus: SKU[];
  retailerLabel: string;
  /** Same retailer control as the simulator tab, so both tabs filter together */
  retailerPicker: ReactNode;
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
  retailerPicker,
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
    CONSTRAINT_PRESETS[0].constraints,
  );
  const [scenarioName, setScenarioName] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const optimization = useMemo(
    () => runMultiSkuOptimization(skus, currentDiscountPct, currentTradeSpend, constraints),
    [skus, currentDiscountPct, currentTradeSpend, constraints],
  );

  const {
    skuResults,
    currentSummary,
    optimizedSummary,
    weightedAvgDiscountPct,
    netProfitGain,
    exceedsBudgetCap,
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
      `CPG_Promo_Scenarios_Comparison_${todayStamp()}.csv`,
    );
  };

  // Identify highest Net Profit among saved scenarios (for subtle "Best Profit" note)
  const bestProfitId = useMemo(() => {
    if (savedScenarios.length < 2) return null;
    return savedScenarios.reduce((best, item) =>
      item.netIncrementalProfit > best.netIncrementalProfit ? item : best,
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
        1,
      ),
    [skuResults],
  );

  // Split the gain, so spending less is never credited to better discounts.
  // Trade spend does not change lift in this model, so a lower cap always "saves" money.
  const spendSaved = currentSummary.tradeSpend - optimizedSummary.tradeSpend;
  const discountGain = Math.round(netProfitGain - spendSaved);
  const everySku = `${currentDiscountPct}% off everything`;
  const verdict =
    discountGain > 0
      ? `A separate discount for each SKU earns ${formatCurrency(discountGain)} more a week than ${everySku}`
      : discountGain < 0
        ? `These limits cost ${formatCurrency(-discountGain)} a week compared with ${everySku}`
        : `These limits earn the same as ${everySku}`;

  const marginChange = optimizedSummary.promoMarginPct - currentSummary.promoMarginPct;
  const tone = (change: number) => (change > 0 ? 'gain' : change < 0 ? 'loss' : 'neutral');
  const formatRoi = (roi: number | null | undefined) =>
    roi == null ? 'N/A' : formatSignedPercent(roi, 1);
  const cell = 'px-3 py-3 whitespace-nowrap';
  const headCell = 'px-3 py-2.5 text-[13px] font-medium text-steel whitespace-nowrap';

  return (
    <div className="lg:grid lg:grid-cols-[340px_minmax(0,1fr)]">
      <aside
        aria-label="Optimizer limits"
        className="space-y-5 bg-rail px-5 pb-6 pt-5 lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:overflow-y-auto lg:px-6 [scrollbar-width:thin]"
      >
        <p className="text-sm leading-snug text-steel">
          Finds the most profitable discount for each SKU inside these limits.
        </p>
        <RangeField
          id="opt-margin-floor"
          label="Lowest margin allowed"
          value={constraints.marginFloorPct}
          max={60}
          format={(value) => `${value}%`}
          onChange={(marginFloorPct) => setConstraints((prev) => ({ ...prev, marginFloorPct }))}
        />
        <RangeField
          id="opt-discount-cap"
          label="Deepest discount allowed"
          value={constraints.maxDiscountPct}
          max={40}
          format={(value) => `${value}%`}
          onChange={(maxDiscountPct) => setConstraints((prev) => ({ ...prev, maxDiscountPct }))}
        />
        <RangeField
          id="opt-budget-cap"
          label="Trade spend cap"
          value={constraints.budgetCap}
          max={15000}
          step={250}
          format={(value) => formatCurrency(value)}
          onChange={(budgetCap) => setConstraints((prev) => ({ ...prev, budgetCap }))}
          help={
            exceedsBudgetCap
              ? `Your promo spends ${formatCurrency(currentTradeSpend)}. The mix is held to this cap.`
              : `Your promo spends ${formatCurrency(currentTradeSpend)}, inside this cap.`
          }
        />
        {retailerPicker}
        <PresetList
          label="Preset limits"
          options={CONSTRAINT_PRESETS.map((preset) => ({
            id: preset.id,
            label: preset.label,
            title: preset.summary,
            detail: `${preset.constraints.marginFloorPct}% margin`,
            isActive:
              constraints.marginFloorPct === preset.constraints.marginFloorPct &&
              constraints.maxDiscountPct === preset.constraints.maxDiscountPct &&
              constraints.budgetCap === preset.constraints.budgetCap,
            onSelect: () => setConstraints(preset.constraints),
          }))}
        />
      </aside>

      <main className="min-w-0 px-5 pb-16 pt-7 lg:px-12 lg:pt-10">
        <div className="mx-auto max-w-[1080px] space-y-14">
          <section aria-label="Result">
            <h2 className="max-w-[24ch] text-[clamp(2rem,4vw,3.25rem)] font-extrabold leading-[1.04] [word-spacing:0.06em] font-stretch-75% [text-wrap:balance]">
              {verdict}
            </h2>
            <p className="mt-4 max-w-[62ch] text-lg leading-snug text-steel">
              {spendSaved > 0
                ? `Holding trade spend to ${formatCurrency(constraints.budgetCap)} saves another ${formatCurrency(spendSaved)}. This model does not link trade spend to sales, so a real cut could also lower lift.`
                : constrainedSkuCount > 0
                  ? `Your limits hold back ${constrainedSkuCount} of ${optimizedSummary.skuCount} SKUs.`
                  : 'Every SKU reaches its own best discount inside these limits.'}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="primary" onClick={handleSaveOptimizedRun}>
                {savedNotice === 'Saved optimized mix' ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                )}
                {savedNotice === 'Saved optimized mix' ? 'Mix saved' : 'Save mix'}
              </Button>
              <Button
                onClick={() =>
                  onApplyOptimalToSimulator(weightedAvgDiscountPct, optimizedSummary.tradeSpend)
                }
              >
                Try the {weightedAvgDiscountPct}% average in the simulator
              </Button>
            </div>
          </section>

          <section>
            <SectionHeading title="Your promo against the mix">
              {retailerLabel}, {optimizedSummary.skuCount}{' '}
              {optimizedSummary.skuCount === 1 ? 'SKU' : 'SKUs'}, per week.
            </SectionHeading>
            <CompareTable
              beforeLabel="Your promo"
              afterLabel="Per-SKU mix"
              rows={[
                {
                  label: 'Discount',
                  before: `${currentDiscountPct}%`,
                  after: `${weightedAvgDiscountPct}% average`,
                  change: '',
                },
                {
                  label: 'Units sold',
                  before: formatInteger(currentSummary.promoUnits),
                  after: formatInteger(optimizedSummary.promoUnits),
                  change: formatSignedInteger(
                    optimizedSummary.promoUnits - currentSummary.promoUnits,
                  ),
                },
                {
                  label: 'Gross revenue',
                  before: formatCurrency(currentSummary.promoRevenue),
                  after: formatCurrency(optimizedSummary.promoRevenue),
                  change: formatSignedCurrency(
                    optimizedSummary.promoRevenue - currentSummary.promoRevenue,
                  ),
                },
                {
                  label: 'Margin after trade spend',
                  before: formatPercent(currentSummary.promoMarginPct),
                  after: formatPercent(optimizedSummary.promoMarginPct),
                  change: `${marginChange > 0 ? '+' : ''}${marginChange.toFixed(1)} pts`,
                },
                {
                  label: 'Trade spend',
                  before: formatCurrency(currentSummary.tradeSpend),
                  after: formatCurrency(optimizedSummary.tradeSpend),
                  change: formatSignedCurrency(-spendSaved),
                },
                {
                  label: 'Net incremental profit',
                  before: formatSignedCurrency(currentSummary.netIncrementalProfit),
                  after: formatSignedCurrency(optimizedSummary.netIncrementalProfit),
                  change: formatSignedCurrency(netProfitGain),
                  tone: tone(netProfitGain),
                },
                {
                  label: 'ROI on total promo cost',
                  before: formatRoi(currentSummary.totalRoiPct),
                  after: formatRoi(optimizedSummary.totalRoiPct),
                  change: '',
                },
              ]}
            />
          </section>

          <section>
            <SectionHeading
              title="Best discount for each SKU"
              aside={
                <div className="flex gap-5 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-sm bg-baseline" aria-hidden="true" />
                    Your promo
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-sm bg-ink" aria-hidden="true" />
                    Mix
                  </span>
                </div>
              }
            >
              Gross profit before trade spend, at your {currentDiscountPct}% and at the mix
              discount.
            </SectionHeading>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[15px]">
                <thead className="border-b-2 border-ink">
                  <tr>
                    <th className={`${headCell} text-left`}>SKU</th>
                    <th className={`${headCell} text-left`}>Retailer</th>
                    <th className={`${headCell} text-right`}>Elasticity</th>
                    <th className={`${headCell} text-right`}>Best discount</th>
                    <th className={`${headCell} text-right`}>Margin</th>
                    <th className={`${headCell} w-44 text-left`}>Gross profit</th>
                    <th className={`${headCell} text-right`}>Gain</th>
                    <th className={`${headCell} text-left`}>Set by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {skuResults.map((res) => {
                    const barWidth = (grossProfit: number) =>
                      `${Math.max(0, (grossProfit / maxSkuGp) * 100)}%`;
                    return (
                      <tr key={skuRowKey(res.sku)}>
                        <td className={cell}>
                          <div className="font-semibold leading-snug">{res.sku.name}</div>
                          <div className="mt-0.5 text-[13px] text-steel">
                            {res.sku.id}, best with no limits {res.unconstrainedOptimalPct}%
                          </div>
                        </td>
                        <td className={cell}>{res.sku.retailer}</td>
                        <td className={`${cell} text-right tabular-nums`}>
                          {res.sku.liftMultiplier.toFixed(1)}x
                        </td>
                        <td className={`${cell} text-right text-lg font-bold tabular-nums`}>
                          {res.optimalDiscountPct}%
                        </td>
                        <td
                          className={`${cell} text-right tabular-nums ${
                            res.optimalRow.promoMarginPctBeforeSpend < constraints.marginFloorPct
                              ? 'font-semibold text-caution'
                              : ''
                          }`}
                        >
                          {formatPercent(res.optimalRow.promoMarginPctBeforeSpend)}
                        </td>
                        <td className="px-3 py-3">
                          <div
                            className="min-w-36 space-y-0.5"
                            title={`Your promo ${formatCurrency(res.currentRow.promoGrossProfitBeforeSpend)}, mix ${formatCurrency(res.optimalRow.promoGrossProfitBeforeSpend)}`}
                          >
                            <div
                              className="h-2.5 rounded-r bg-baseline"
                              style={{
                                width: barWidth(res.currentRow.promoGrossProfitBeforeSpend),
                              }}
                            />
                            <div
                              className="h-2.5 rounded-r bg-ink"
                              style={{
                                width: barWidth(res.optimalRow.promoGrossProfitBeforeSpend),
                              }}
                            />
                          </div>
                        </td>
                        <td
                          className={`${cell} text-right tabular-nums ${
                            Math.round(res.profitGainVsCurrent) > 0
                              ? 'text-gain'
                              : Math.round(res.profitGainVsCurrent) < 0
                                ? 'text-loss'
                                : 'text-steel'
                          }`}
                        >
                          {formatSignedCurrency(res.profitGainVsCurrent)}
                        </td>
                        <td className={cell}>{SET_BY_LABELS[res.bindingConstraint]}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <SectionHeading
              title={`Saved scenarios (${savedScenarios.length})`}
              aside={
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveCurrentRun();
                    }}
                    placeholder="Name (optional)"
                    aria-label="Scenario name"
                    className="h-10 w-48 rounded-md border border-steel/60 bg-white px-3 text-sm placeholder:text-steel"
                  />
                  <Button onClick={handleSaveCurrentRun}>
                    {savedNotice === 'Saved current run' ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                    )}
                    {savedNotice === 'Saved current run' ? 'Promo saved' : 'Save your promo'}
                  </Button>
                  <Button onClick={handleExportScenariosCsv}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Export CSV
                  </Button>
                </div>
              }
            >
              Compare runs side by side. They are kept in this browser only.
            </SectionHeading>

            {savedScenarios.length === 0 ? (
              <p className="border-t-2 border-ink pt-4 text-[15px]">
                Nothing saved yet. Save your promo or the mix, change something, then save again to
                compare.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[15px]">
                  <thead className="border-b-2 border-ink">
                    <tr>
                      <th className={`${headCell} text-left`}>Scenario</th>
                      <th className={`${headCell} text-right`}>Discount</th>
                      <th className={`${headCell} text-right`}>Trade spend</th>
                      <th className={`${headCell} text-right`}>Extra units</th>
                      <th className={`${headCell} text-right`}>Revenue</th>
                      <th className={`${headCell} text-right`}>Margin</th>
                      <th className={`${headCell} text-right`}>Net profit</th>
                      <th className={`${headCell} text-right`}>ROI on total cost</th>
                      <th className={headCell}>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line tabular-nums">
                    {savedScenarios.map((sc) => (
                      <tr key={sc.id}>
                        <td className="min-w-44 px-3 py-3">
                          <div className="font-semibold leading-snug">{sc.name}</div>
                          <div className="mt-0.5 text-[13px] text-steel">
                            {sc.retailerLabel}, {sc.createdAt}
                            {sc.id === bestProfitId && (
                              <span className="font-semibold text-gain">, best profit</span>
                            )}
                          </div>
                        </td>
                        <td className={`${cell} text-right`}>{sc.discountLabel}</td>
                        <td className={`${cell} text-right`}>{formatCurrency(sc.tradeSpend)}</td>
                        <td className={`${cell} text-right`}>
                          {formatSignedInteger(sc.incrementalUnits)}
                        </td>
                        <td className={`${cell} text-right`}>{formatCurrency(sc.promoRevenue)}</td>
                        <td className={`${cell} text-right`}>{formatPercent(sc.promoMarginPct)}</td>
                        <td
                          className={`${cell} text-right font-semibold ${
                            sc.netIncrementalProfit >= 0 ? 'text-gain' : 'text-loss'
                          }`}
                        >
                          {formatSignedCurrency(sc.netIncrementalProfit)}
                        </td>
                        <td className={`${cell} text-right`}>{formatRoi(sc.totalRoiPct)}</td>
                        <td className={`${cell} text-right`}>
                          <button
                            type="button"
                            onClick={() => onLoadScenario(sc.discountPctNumeric, sc.tradeSpend)}
                            className="min-h-9 px-1 text-sm font-semibold underline underline-offset-2 cursor-pointer"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteScenario(sc.id)}
                            aria-label={`Delete ${sc.name}`}
                            className="ml-2 inline-flex h-9 w-9 items-center justify-center rounded-md align-middle text-steel transition-colors hover:bg-rail hover:text-loss cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
