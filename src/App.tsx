/**
 * ============================================================================
 * ROOT COMPONENT: src/App.tsx
 * ============================================================================
 * Excel / Python Analogy:
 *   - Think of `App.tsx` as your main Excel workbook sheet:
 *       1. `useState(...)`   = blue input cells (sliders, filter, drawer switch)
 *       2. `useMemo(...)`    = cached formula cells that auto-recalc on change
 *       3. JSX return block  = the clean dashboard layout displayed on screen
 *   - Everything runs 100% locally in the browser using synthetic mock data.
 *     Zero external API calls, zero paid services, zero API keys needed.
 */

import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_DISCOUNT_PCT,
  DEFAULT_TRADE_SPEND,
  RETAILERS,
  SAMPLE_SKUS,
  type Retailer,
} from './data/skus.ts';
import {
  calculateSkuRow,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
  groupByRetailer,
  summarizePortfolio,
} from './utils/promoMath.ts';
import { RetailerRevenueChart } from './components/RetailerRevenueChart.tsx';
import { SkuTable } from './components/SkuTable.tsx';
import { StackExplainerDrawer } from './components/StackExplainerDrawer.tsx';

export default function App() {
  /* -------------------------------------------------------------------------
   * 1. INPUT STATE (like editable blue cells in an Excel model)
   * ------------------------------------------------------------------------- */
  const [promoDiscountPct, setPromoDiscountPct] = useState<number>(DEFAULT_DISCOUNT_PCT);
  const [tradeSpend, setTradeSpend] = useState<number>(DEFAULT_TRADE_SPEND);
  const [selectedRetailer, setSelectedRetailer] = useState<'All' | Retailer>('All');
  const [showExplainer, setShowExplainer] = useState<boolean>(false);

  /* -------------------------------------------------------------------------
   * 2. CALCULATED MODEL (like Excel formula columns + PivotTable summaries)
   *    `useMemo` prevents redundant recalculations if an unrelated toggle
   *    (like `showExplainer`) opens or closes.
   * ------------------------------------------------------------------------- */
  const allSimulatedRows = useMemo(
    () => SAMPLE_SKUS.map((sku) => calculateSkuRow(sku, promoDiscountPct)),
    [promoDiscountPct]
  );

  // Filtered rows feed the KPI cards, profit bridge, and SKU table
  const filteredRows = useMemo(
    () =>
      selectedRetailer === 'All'
        ? allSimulatedRows
        : allSimulatedRows.filter((row) => row.retailer === selectedRetailer),
    [allSimulatedRows, selectedRetailer]
  );

  // Always show all 3 retailers in the bar chart so clicking can cross-filter
  const retailerChartData = useMemo(
    () => groupByRetailer(allSimulatedRows, RETAILERS),
    [allSimulatedRows]
  );

  const summary = useMemo(
    () => summarizePortfolio(filteredRows, tradeSpend),
    [filteredRows, tradeSpend]
  );

  const marginDeltaPts = summary.promoMarginPct - summary.baselineMarginPct;
  const selectedRetailerLabel =
    selectedRetailer === 'All' ? 'All Retailers' : selectedRetailer;

  const isDefaultState =
    promoDiscountPct === DEFAULT_DISCOUNT_PCT &&
    tradeSpend === DEFAULT_TRADE_SPEND &&
    selectedRetailer === 'All';

  const handleReset = () => {
    setPromoDiscountPct(DEFAULT_DISCOUNT_PCT);
    setTradeSpend(DEFAULT_TRADE_SPEND);
    setSelectedRetailer('All');
  };

  /* -------------------------------------------------------------------------
   * 3. RENDERED DASHBOARD
   * ------------------------------------------------------------------------- */
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar: 3 clean single-line zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <a
            href="#overview"
            className="text-base sm:text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            Promo Lift Simulator
          </a>

          {/* Zone 2: Concise navigation links */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
            aria-label="Page sections"
          >
            <a
              href="#overview"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#retailer-chart"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Retailer Chart
            </a>
            <a
              href="#sku-table"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              SKU Table
            </a>
          </nav>

          {/* Zone 3: Required "Explain This Stack" toggle switch */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={showExplainer}
              onClick={() => setShowExplainer((prev) => !prev)}
              className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-200 hover:text-white cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <span className="whitespace-nowrap">Explain This Stack</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors duration-200 ${
                  showExplainer
                    ? 'bg-sky-500 border-sky-400'
                    : 'bg-slate-800 border-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                    showExplainer ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        id="overview"
        className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9 space-y-6"
      >
        {/* Concise Heading & Context */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100 [text-wrap:balance]">
              CPG Promo Lift &amp; Margin Simulator
            </h1>
            <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
              Model weekly trade promotion depth and fixed spend across 6 synthetic SKUs at
              Walmart, Target, and Kroger. Adjust either slider to recalculate lift, margin,
              and ROI instantly.
            </p>
          </div>

          <button
            type="button"
            onClick={handleReset}
            disabled={isDefaultState}
            className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto ${
              isDefaultState
                ? 'border-slate-800/80 text-slate-600 cursor-not-allowed'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset defaults</span>
          </button>
        </div>

        {/* Simulation Controls Panel (Inputs: 2 Sliders + Retailer Slicer) */}
        <section
          aria-label="Simulation controls"
          className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            {/* Slider 1: Promo Discount % (0% - 40%) */}
            <div className="lg:col-span-4 space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <label
                  htmlFor="discount-slider"
                  className="text-sm font-medium text-slate-200"
                >
                  Promo Discount %
                </label>
                <span className="font-mono text-lg font-semibold tabular-nums text-sky-400">
                  {promoDiscountPct}%
                </span>
              </div>
              <input
                id="discount-slider"
                type="range"
                min={0}
                max={40}
                step={1}
                value={promoDiscountPct}
                onChange={(e) => setPromoDiscountPct(Number(e.target.value))}
                className="promo-slider"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                <span>0% (No promo)</span>
                <span>20%</span>
                <span>40%</span>
              </div>
            </div>

            {/* Slider 2: Trade Spend ($) */}
            <div className="lg:col-span-4 space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <label
                  htmlFor="spend-slider"
                  className="text-sm font-medium text-slate-200"
                >
                  Trade Spend ($)
                </label>
                <span className="font-mono text-lg font-semibold tabular-nums text-sky-400">
                  {formatCurrency(tradeSpend)}
                </span>
              </div>
              <input
                id="spend-slider"
                type="range"
                min={0}
                max={15000}
                step={250}
                value={tradeSpend}
                onChange={(e) => setTradeSpend(Number(e.target.value))}
                className="promo-slider"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                <span>$0</span>
                <span>$7,500</span>
                <span>$15,000</span>
              </div>
            </div>

            {/* Interactive Retailer Filter Slicer */}
            <div className="lg:col-span-4 space-y-2.5">
              <span className="block text-sm font-medium text-slate-200">
                Retailer Filter
              </span>
              <div
                className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800"
                role="group"
                aria-label="Filter by retailer"
              >
                {(['All', ...RETAILERS] as const).map((option) => {
                  const isActive = selectedRetailer === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setSelectedRetailer(option)}
                      aria-pressed={isActive}
                      className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {option === 'All' ? 'All' : option}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                Trade spend applies directly to the active view ({summary.skuCount} SKUs).
              </p>
            </div>
          </div>
        </section>

        {/* 4 Live KPI Cards */}
        <section
          aria-label="Key performance indicators"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {/* KPI 1: Incremental Units */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-400">Incremental Units</div>
            <div className="mt-2 font-mono text-2xl sm:text-[26px] font-semibold tabular-nums text-slate-100">
              {formatSignedInteger(summary.incrementalUnits)}
            </div>
            <div className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
              <span
                className={
                  summary.unitLiftPct > 0 ? 'text-emerald-400' : 'text-slate-400'
                }
              >
                {formatSignedPercent(summary.unitLiftPct, 1)} lift
              </span>
              <span className="text-slate-600 mx-1.5">·</span>
              <span>{summary.baselineUnits.toLocaleString('en-US')} base</span>
            </div>
          </div>

          {/* KPI 2: Gross Revenue */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-400">Gross Revenue</div>
            <div className="mt-2 font-mono text-2xl sm:text-[26px] font-semibold tabular-nums text-slate-100">
              {formatCurrency(summary.promoRevenue)}
            </div>
            <div className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
              <span
                className={
                  summary.revenueDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {formatSignedCurrency(summary.revenueDelta)}
              </span>
              <span className="text-slate-600 mx-1.5">·</span>
              <span>vs {formatCurrency(summary.baselineRevenue)}</span>
            </div>
          </div>

          {/* KPI 3: Promo Margin % (Net of Trade Spend) */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-400">Promo Margin %</div>
            <div
              className={`mt-2 font-mono text-2xl sm:text-[26px] font-semibold tabular-nums ${
                summary.promoMarginPct < 0 ? 'text-rose-400' : 'text-slate-100'
              }`}
            >
              {formatPercent(summary.promoMarginPct)}
            </div>
            <div className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
              <span
                className={
                  marginDeltaPts >= 0 ? 'text-emerald-400' : 'text-amber-400'
                }
              >
                {marginDeltaPts > 0 ? '+' : ''}
                {marginDeltaPts.toFixed(1)} pts
              </span>
              <span className="text-slate-600 mx-1.5">·</span>
              <span>{formatPercent(summary.baselineMarginPct)} base</span>
            </div>
          </div>

          {/* KPI 4: Promo ROI */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-400">Promo ROI</div>
            <div
              className={`mt-2 font-mono text-2xl sm:text-[26px] font-semibold tabular-nums ${
                summary.roiPct === null
                  ? 'text-slate-300'
                  : summary.roiPct >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
              }`}
            >
              {summary.roiPct === null ? 'N/A' : formatSignedPercent(summary.roiPct, 1)}
            </div>
            <div className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
              {summary.roiPct === null ? (
                <span>No trade spend entered</span>
              ) : (
                <>
                  <span
                    className={
                      summary.netIncrementalProfit >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }
                  >
                    {formatSignedCurrency(summary.netIncrementalProfit)}
                  </span>
                  <span className="text-slate-600 mx-1.5">·</span>
                  <span>net profit</span>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Chart + P&L Profit Bridge */}
        <section
          id="retailer-chart"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
        >
          <div className="lg:col-span-8">
            <RetailerRevenueChart
              data={retailerChartData}
              selectedRetailer={selectedRetailer}
              onSelectRetailer={setSelectedRetailer}
            />
          </div>

          {/* Profit Bridge & Plain-English Formulas (Excel Calculation Block) */}
          <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-100">
                Profit Bridge ({selectedRetailerLabel})
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Weekly gross profit reconciliation after fixed trade spend.
              </p>

              <dl className="mt-5 space-y-3 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-400">Baseline Gross Profit</dt>
                  <dd className="font-mono tabular-nums text-slate-200">
                    {formatCurrency(summary.baselineGrossProfit)}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-400">Incremental Gross Profit</dt>
                  <dd
                    className={`font-mono tabular-nums ${
                      summary.incrementalGrossProfitBeforeSpend >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatSignedCurrency(summary.incrementalGrossProfitBeforeSpend)}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-400">Fixed Trade Spend</dt>
                  <dd className="font-mono tabular-nums text-amber-400">
                    {summary.tradeSpend > 0
                      ? `-${formatCurrency(summary.tradeSpend)}`
                      : '$0'}
                  </dd>
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-baseline justify-between gap-3 font-medium">
                  <dt className="text-slate-100">Net Incremental Profit</dt>
                  <dd
                    className={`font-mono tabular-nums ${
                      summary.netIncrementalProfit >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatSignedCurrency(summary.netIncrementalProfit)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Compact transparent formula note */}
            <div className="pt-4 border-t border-slate-800/80 space-y-1.5 text-[11px] leading-relaxed">
              <div className="font-medium text-slate-300">Model formulas</div>
              <div className="font-mono text-slate-400">
                Promo Units = Base × (1 + Disc% × LiftMult)
              </div>
              <div className="font-mono text-slate-400">
                ROI = (Inc. Gross Profit − Spend) ÷ Spend
              </div>
            </div>
          </div>
        </section>

        {/* Detailed 6-SKU Breakdown Table */}
        <SkuTable
          rows={filteredRows}
          activeDiscountPct={promoDiscountPct}
          selectedRetailerLabel={selectedRetailerLabel}
        />
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            100% synthetic sample dataset for Walmart, Target, and Kroger. Runs locally in
            your browser.
          </span>
          <button
            type="button"
            onClick={() => setShowExplainer(true)}
            className="text-slate-400 hover:text-sky-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            How this app is structured
          </button>
        </div>
      </footer>

      {/* Slide-over Educational Drawer */}
      <StackExplainerDrawer
        isOpen={showExplainer}
        onClose={() => setShowExplainer(false)}
      />
    </div>
  );
}
