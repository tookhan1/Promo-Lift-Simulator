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

import { useEffect, useMemo, useState } from 'react';
import { Check, Download, Presentation, RotateCcw, Upload } from 'lucide-react';
import {
  DEFAULT_DISCOUNT_PCT,
  DEFAULT_TRADE_SPEND,
  SAMPLE_SKUS,
  SIMULATION_PRESETS,
  skuRowKey,
  type Retailer,
  type SKU,
  type SimulationPreset,
} from './data/skus.ts';
import {
  buildExportCsvFilename,
  buildSimulationCsv,
  calculateSkuRow,
  downloadCsvFile,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
  groupByRetailer,
  summarizePortfolio,
} from './utils/promoMath.ts';
import { exportExecutiveDeck } from './utils/exportDeck.ts';
import { type SavedScenario } from './utils/optimizer.ts';
import { DataImportModal } from './components/DataImportModal.tsx';
import { MarginSensitivityChart } from './components/MarginSensitivityChart.tsx';
import { RetailerRevenueChart } from './components/RetailerRevenueChart.tsx';
import { ScenarioPlannerTab } from './components/ScenarioPlannerTab.tsx';
import { SkuTable } from './components/SkuTable.tsx';
import { StackExplainerDrawer } from './components/StackExplainerDrawer.tsx';

const SCENARIOS_STORAGE_KEY = 'cpg-promo-saved-scenarios-v1';

function loadSavedScenarios(): SavedScenario[] {
  try {
    const raw = window.localStorage.getItem(SCENARIOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedScenario[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  /* -------------------------------------------------------------------------
   * 1. INPUT STATE (like editable blue cells in an Excel model)
   * ------------------------------------------------------------------------- */
  // Active dataset: starts with synthetic SAMPLE_SKUS, replaced on CSV upload
  const [activeSkus, setActiveSkus] = useState<SKU[]>(SAMPLE_SKUS);
  const [customDataSource, setCustomDataSource] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState<boolean>(false);

  const [promoDiscountPct, setPromoDiscountPct] = useState<number>(DEFAULT_DISCOUNT_PCT);
  const [tradeSpend, setTradeSpend] = useState<number>(DEFAULT_TRADE_SPEND);
  const [selectedRetailer, setSelectedRetailer] = useState<'All' | Retailer>('All');
  const [selectedSkuKey, setSelectedSkuKey] = useState<string>(skuRowKey(SAMPLE_SKUS[0]));
  const [activeTab, setActiveTab] = useState<'simulator' | 'planner'>('simulator');
  const [savedScenarios, setSavedScenarios] = useState<SavedScenario[]>(() =>
    loadSavedScenarios()
  );
  const [showExplainer, setShowExplainer] = useState<boolean>(false);
  const [justExported, setJustExported] = useState<boolean>(false);
  const [isExportingDeck, setIsExportingDeck] = useState<boolean>(false);
  const [deckExported, setDeckExported] = useState<boolean>(false);

  // Persist saved comparison scenarios cleanly in localStorage (zero backend)
  useEffect(() => {
    try {
      window.localStorage.setItem(
        SCENARIOS_STORAGE_KEY,
        JSON.stringify(savedScenarios)
      );
    } catch {
      // Ignore quota/private-mode storage errors silently
    }
  }, [savedScenarios]);

  useEffect(() => {
    if (!justExported) return;
    const timer = window.setTimeout(() => setJustExported(false), 1800);
    return () => window.clearTimeout(timer);
  }, [justExported]);

  useEffect(() => {
    if (!deckExported) return;
    const timer = window.setTimeout(() => setDeckExported(false), 2000);
    return () => window.clearTimeout(timer);
  }, [deckExported]);

  /* -------------------------------------------------------------------------
   * 2. CALCULATED MODEL (like Excel formula columns + PivotTable summaries)
   *    `useMemo` prevents redundant recalculations if an unrelated toggle
   *    (like `showExplainer`) opens or closes.
   * ------------------------------------------------------------------------- */
  // Derive unique retailers from whichever dataset is loaded (works for custom CSVs too)
  const activeRetailers = useMemo(
    () => Array.from(new Set(activeSkus.map((sku) => sku.retailer))),
    [activeSkus]
  );

  const allSimulatedRows = useMemo(
    () => activeSkus.map((sku) => calculateSkuRow(sku, promoDiscountPct)),
    [activeSkus, promoDiscountPct]
  );

  // Filtered raw SKUs (passed to the Multi-SKU optimizer so it respects retailer filter)
  const filteredSkus = useMemo(
    () =>
      selectedRetailer === 'All'
        ? activeSkus
        : activeSkus.filter((sku) => sku.retailer === selectedRetailer),
    [activeSkus, selectedRetailer]
  );

  // Filtered rows feed the KPI cards, profit bridge, and SKU table
  const filteredRows = useMemo(
    () =>
      selectedRetailer === 'All'
        ? allSimulatedRows
        : allSimulatedRows.filter((row) => row.retailer === selectedRetailer),
    [allSimulatedRows, selectedRetailer]
  );

  // Always show all active retailers in the bar chart so clicking can cross-filter
  const retailerChartData = useMemo(
    () => groupByRetailer(allSimulatedRows, activeRetailers),
    [allSimulatedRows, activeRetailers]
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

  // Applies both slider input values at once from a saved scenario preset
  const handleApplyPreset = (preset: SimulationPreset) => {
    setPromoDiscountPct(preset.discountPct);
    setTradeSpend(preset.tradeSpend);
  };

  // Loads a validated & auto-cleaned client CSV dataset into the simulator
  const handleImportSkus = (newSkus: SKU[], sourceFileName: string) => {
    setActiveSkus(newSkus);
    setCustomDataSource(sourceFileName);
    setSelectedRetailer('All');
    setSelectedSkuKey(skuRowKey(newSkus[0]));
  };

  // Restores the 6 built-in synthetic sample SKUs
  const handleRestoreSampleData = () => {
    setActiveSkus(SAMPLE_SKUS);
    setCustomDataSource(null);
    setSelectedRetailer('All');
    setSelectedSkuKey(skuRowKey(SAMPLE_SKUS[0]));
  };

  // Generates and downloads a clean Excel-ready CSV of the active summary + SKU table
  const handleExportCsv = () => {
    const csv = buildSimulationCsv({
      rows: filteredRows,
      summary,
      retailerLabel: selectedRetailerLabel,
      discountPct: promoDiscountPct,
      tradeSpend,
    });
    const filename = buildExportCsvFilename(
      selectedRetailerLabel,
      promoDiscountPct,
      tradeSpend
    );
    downloadCsvFile(csv, filename);
    setJustExported(true);
  };

  // Generates and downloads a 5-slide editable PowerPoint (.pptx) executive deck
  const handleExportDeck = async () => {
    if (isExportingDeck) return;
    const selectedSku =
      activeSkus.find((sku) => skuRowKey(sku) === selectedSkuKey) ?? activeSkus[0];
    if (!selectedSku) return;

    setIsExportingDeck(true);
    try {
      await exportExecutiveDeck({
        rows: filteredRows,
        summary,
        retailerData: retailerChartData,
        selectedSku,
        retailerLabel: selectedRetailerLabel,
        discountPct: promoDiscountPct,
        tradeSpend,
        customDataSource,
      });
      setDeckExported(true);
    } finally {
      setIsExportingDeck(false);
    }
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
              onClick={() => setActiveTab('simulator')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#retailer-chart"
              onClick={() => setActiveTab('simulator')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Retailer Chart
            </a>
            <a
              href="#elasticity-chart"
              onClick={() => setActiveTab('simulator')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Price Elasticity
            </a>
            <a
              href="#sku-table"
              onClick={() => setActiveTab('simulator')}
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
              {customDataSource ? (
                <>
                  Viewing uploaded file{' '}
                  <span className="font-mono text-sky-300">{customDataSource}</span>
                  <span className="mx-1.5 text-slate-600">·</span>
                  <span>{activeSkus.length} SKUs</span>
                  <span className="mx-1.5 text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={handleRestoreSampleData}
                    className="text-slate-300 hover:text-white underline cursor-pointer"
                  >
                    Restore sample data
                  </button>
                </>
              ) : (
                <>
                  Model weekly trade promotion depth and fixed spend across{' '}
                  {activeSkus.length} synthetic SKUs at Walmart, Target, and Kroger.
                  Adjust sliders or import your own CSV file to simulate custom data.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Import CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-sky-400/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 hover:text-sky-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              {justExported ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>CSV downloaded</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export CSV</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleExportDeck()}
              disabled={isExportingDeck}
              className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isExportingDeck
                  ? 'border-slate-700 bg-slate-800 text-slate-400 cursor-wait'
                  : 'border-sky-400/60 bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer'
              }`}
            >
              {deckExported ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Deck downloaded</span>
                </>
              ) : (
                <>
                  <Presentation className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isExportingDeck ? 'Building deck...' : 'Export Deck (.pptx)'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={isDefaultState}
              className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isDefaultState
                  ? 'border-slate-800/80 text-slate-600 cursor-not-allowed'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset defaults</span>
            </button>
          </div>
        </div>

        {/* Workspace View Switcher: Simulator vs Optimizer & Scenarios */}
        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800"
          role="tablist"
          aria-label="Workspace views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'simulator'}
            onClick={() => setActiveTab('simulator')}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'simulator'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Simulator
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'planner'}
            onClick={() => setActiveTab('planner')}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'planner'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Optimizer &amp; Scenarios
            {savedScenarios.length > 0 && (
              <span className="ml-1.5 font-mono text-[11px] text-sky-400">
                ({savedScenarios.length})
              </span>
            )}
          </button>
        </div>

        {activeTab === 'planner' ? (
          <ScenarioPlannerTab
            skus={filteredSkus}
            retailerLabel={selectedRetailerLabel}
            currentDiscountPct={promoDiscountPct}
            currentTradeSpend={tradeSpend}
            savedScenarios={savedScenarios}
            onSaveScenario={(scenario) =>
              setSavedScenarios((prev) => [scenario, ...prev])
            }
            onDeleteScenario={(id) =>
              setSavedScenarios((prev) => prev.filter((item) => item.id !== id))
            }
            onLoadScenario={(discountPct, spend) => {
              setPromoDiscountPct(discountPct);
              setTradeSpend(spend);
              setActiveTab('simulator');
            }}
            onApplyOptimalToSimulator={(avgDiscountPct, cappedSpend) => {
              setPromoDiscountPct(avgDiscountPct);
              setTradeSpend(cappedSpend);
              setActiveTab('simulator');
            }}
          />
        ) : (
          <>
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
              {activeRetailers.length <= 4 ? (
                <div
                  className="grid gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800"
                  style={{
                    gridTemplateColumns: `repeat(${activeRetailers.length + 1}, minmax(0, 1fr))`,
                  }}
                  role="group"
                  aria-label="Filter by retailer"
                >
                  {(['All', ...activeRetailers] as const).map((option) => {
                    const isActive = selectedRetailer === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setSelectedRetailer(option)}
                        aria-pressed={isActive}
                        className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer truncate ${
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
              ) : (
                <select
                  value={selectedRetailer}
                  onChange={(e) => setSelectedRetailer(e.target.value)}
                  aria-label="Filter by retailer"
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 cursor-pointer"
                >
                  <option value="All">All Retailers ({activeRetailers.length})</option>
                  {activeRetailers.map((retailer) => (
                    <option key={retailer} value={retailer}>
                      {retailer}
                    </option>
                  ))}
                </select>
              )}
              <p className="text-[11px] text-slate-500">
                Trade spend applies directly to the active view ({summary.skuCount} SKUs).
              </p>
            </div>
          </div>

          {/* Quick-Action Scenario Presets Row */}
          <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-400 whitespace-nowrap">
              Quick scenarios
            </span>
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Simulation presets"
            >
              {SIMULATION_PRESETS.map((preset) => {
                const isActive =
                  promoDiscountPct === preset.discountPct &&
                  tradeSpend === preset.tradeSpend;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    title={preset.summary}
                    aria-pressed={isActive}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      isActive
                        ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                        : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      {preset.discountPct}% · {formatCurrency(preset.tradeSpend)}
                    </span>
                  </button>
                );
              })}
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

          {/* KPI 4: ROI on the full promo cost (markdown + fixed spend) */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-400">ROI on Total Promo Cost</div>
            <div
              className={`mt-2 font-mono text-2xl sm:text-[26px] font-semibold tabular-nums ${
                summary.totalRoiPct === null
                  ? 'text-slate-300'
                  : summary.totalRoiPct >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
              }`}
            >
              {summary.totalRoiPct === null
                ? 'N/A'
                : formatSignedPercent(summary.totalRoiPct, 1)}
            </div>
            <div className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
              {summary.roiPct === null ? (
                <span>No fixed trade spend</span>
              ) : (
                <span>
                  {formatSignedPercent(summary.roiPct, 1)} on fixed spend
                </span>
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

              <p className="mt-3 text-xs text-slate-400 leading-relaxed">
                Total promo cost is{' '}
                <span className="font-mono tabular-nums text-slate-300">
                  {formatCurrency(summary.totalPromoInvestment)}
                </span>
                :{' '}
                <span className="font-mono tabular-nums text-slate-300">
                  {formatCurrency(summary.markdownCost)}
                </span>{' '}
                in price discounts (already counted in the gross profit above) plus fixed
                trade spend.
              </p>
            </div>

            {/* Compact transparent formula note */}
            <div className="pt-4 border-t border-slate-800/80 space-y-1.5 text-[11px] leading-relaxed">
              <div className="font-medium text-slate-300">Model formulas</div>
              <div className="font-mono text-slate-400">
                Promo Units = Base × (1 + Disc% × LiftMult)
              </div>
              <div className="font-mono text-slate-400">
                ROI = Net Incr. Profit ÷ (Discount Cost + Spend)
              </div>
            </div>
          </div>
        </section>

        {/* Price Elasticity & Margin Curve for the selected SKU */}
        <MarginSensitivityChart
          skus={activeSkus}
          selectedSkuKey={selectedSkuKey}
          onSelectSkuKey={setSelectedSkuKey}
          activeDiscountPct={promoDiscountPct}
        />

        {/* Detailed SKU Breakdown Table (click a row to inspect in chart above) */}
        <SkuTable
          rows={filteredRows}
          activeDiscountPct={promoDiscountPct}
          selectedRetailerLabel={selectedRetailerLabel}
          selectedSkuKey={selectedSkuKey}
          onSelectSkuKey={setSelectedSkuKey}
        />
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {customDataSource
              ? `Custom CSV loaded locally (${customDataSource}). No data leaves your browser.`
              : '100% synthetic sample dataset for Walmart, Target, and Kroger. Runs locally in your browser.'}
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

      {/* Client CSV Import & Auto-Cleaning Modal */}
      <DataImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImportSkus={handleImportSkus}
        isUsingCustomData={Boolean(customDataSource)}
        onRestoreSampleData={handleRestoreSampleData}
      />

      {/* Slide-over Educational Drawer */}
      <StackExplainerDrawer
        isOpen={showExplainer}
        onClose={() => setShowExplainer(false)}
      />
    </div>
  );
}
