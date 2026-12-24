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
import {
  BookOpen,
  FileSpreadsheet,
  FileText,
  Moon,
  Presentation,
  RotateCcw,
  Sun,
  Upload,
} from 'lucide-react';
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
import { buildExportCsvFilename, buildSimulationCsv, downloadCsvFile } from './utils/exportCsv.ts';
import {
  buildVerdict,
  calculateSkuRow,
  formatCurrency,
  formatInteger,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
  groupByRetailer,
  summarizePortfolio,
} from './utils/promoMath.ts';
import { exportExecutiveDeck } from './utils/exportDeck.ts';
import { exportReportWorkbook, type ReportOptions } from './utils/exportWorkbook.ts';
import {
  CONSTRAINT_PRESETS,
  type OptimizationConstraints,
  type SavedScenario,
} from './utils/optimizer.ts';
import { DataImportModal } from './components/DataImportModal.tsx';
import { MarginSensitivityChart } from './components/MarginSensitivityChart.tsx';
import { ProfitCurve } from './components/ProfitCurve.tsx';
import { RetailerRevenueChart } from './components/RetailerRevenueChart.tsx';
import { ScenarioPlannerTab } from './components/ScenarioPlannerTab.tsx';
import { ShelfTag } from './components/ShelfTag.tsx';
import { SkuTable } from './components/SkuTable.tsx';
import { StackExplainerDrawer } from './components/StackExplainerDrawer.tsx';
import { useTheme } from './hooks/useTheme.ts';
import {
  Button,
  CompareTable,
  PresetList,
  RangeField,
  RetailerPicker,
  SectionHeading,
} from './components/ui.tsx';

type ExportKind = 'excel' | 'csv' | 'deck';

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
  const [savedScenarios, setSavedScenarios] = useState<SavedScenario[]>(() => loadSavedScenarios());
  // Optimizer limits live here so the exports use the same ones as the optimizer tab
  const [constraints, setConstraints] = useState<OptimizationConstraints>(
    CONSTRAINT_PRESETS[0].constraints,
  );
  const [theme, toggleTheme] = useTheme();
  const [showExplainer, setShowExplainer] = useState<boolean>(false);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [exportStatus, setExportStatus] = useState<{ text: string; isError: boolean } | null>(null);

  // Persist saved comparison scenarios cleanly in localStorage (zero backend)
  useEffect(() => {
    try {
      window.localStorage.setItem(SCENARIOS_STORAGE_KEY, JSON.stringify(savedScenarios));
    } catch {
      // Ignore quota/private-mode storage errors silently
    }
  }, [savedScenarios]);

  /* -------------------------------------------------------------------------
   * 2. CALCULATED MODEL (like Excel formula columns + PivotTable summaries)
   *    `useMemo` prevents redundant recalculations if an unrelated toggle
   *    (like `showExplainer`) opens or closes.
   * ------------------------------------------------------------------------- */
  // Derive unique retailers from whichever dataset is loaded (works for custom CSVs too)
  const activeRetailers = useMemo(
    () => Array.from(new Set(activeSkus.map((sku) => sku.retailer))),
    [activeSkus],
  );

  const allSimulatedRows = useMemo(
    () => activeSkus.map((sku) => calculateSkuRow(sku, promoDiscountPct)),
    [activeSkus, promoDiscountPct],
  );

  // Filtered raw SKUs (passed to the Multi-SKU optimizer so it respects retailer filter)
  const filteredSkus = useMemo(
    () =>
      selectedRetailer === 'All'
        ? activeSkus
        : activeSkus.filter((sku) => sku.retailer === selectedRetailer),
    [activeSkus, selectedRetailer],
  );

  // Filtered rows feed the KPI cards, profit bridge, and SKU table
  const filteredRows = useMemo(
    () =>
      selectedRetailer === 'All'
        ? allSimulatedRows
        : allSimulatedRows.filter((row) => row.retailer === selectedRetailer),
    [allSimulatedRows, selectedRetailer],
  );

  // Always show all active retailers in the bar chart so clicking can cross-filter
  const retailerChartData = useMemo(
    () => groupByRetailer(allSimulatedRows, activeRetailers),
    [allSimulatedRows, activeRetailers],
  );

  const summary = useMemo(
    () => summarizePortfolio(filteredRows, tradeSpend),
    [filteredRows, tradeSpend],
  );

  // The last export message belongs to the old numbers once anything changes
  useEffect(() => setExportStatus(null), [filteredRows, tradeSpend]);

  const marginDeltaPts = summary.promoMarginPct - summary.baselineMarginPct;
  const verdict = buildVerdict(summary, promoDiscountPct);

  // The shelf tag, margin curve and deck follow the row picked in the SKU table.
  // If the retailer filter hides that row, they move to the first row in view.
  const selectedRow =
    filteredRows.find((row) => skuRowKey(row) === selectedSkuKey) ??
    filteredRows[0] ??
    allSimulatedRows[0];
  const visibleSkuKey = skuRowKey(selectedRow);
  const selectedRetailerLabel = selectedRetailer === 'All' ? 'All Retailers' : selectedRetailer;

  const isDefaultState =
    promoDiscountPct === DEFAULT_DISCOUNT_PCT &&
    tradeSpend === DEFAULT_TRADE_SPEND &&
    selectedRetailer === 'All';

  const handleReset = () => {
    setPromoDiscountPct(DEFAULT_DISCOUNT_PCT);
    setTradeSpend(DEFAULT_TRADE_SPEND);
    setSelectedRetailer('All');
  };

  const handleChangeTab = (tab: 'simulator' | 'planner') => {
    setActiveTab(tab);
    window.scrollTo(0, 0);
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

  // Everything the Excel report and the PowerPoint deck are built from
  const report: ReportOptions = {
    rows: filteredRows,
    filteredSkus,
    summary,
    retailerLabel: selectedRetailerLabel,
    discountPct: promoDiscountPct,
    tradeSpend,
    constraints,
    savedScenarios,
    customDataSource,
  };

  /** Runs one export and says what happened, so a problem is never silent */
  const runExport = async (kind: ExportKind, createFile: () => string | Promise<string>) => {
    if (exporting) return;
    setExporting(kind);
    setExportStatus(null);
    try {
      const filename = await createFile();
      const skus = `${filteredRows.length} ${filteredRows.length === 1 ? 'SKU' : 'SKUs'}`;
      setExportStatus({ text: `Exported ${skus} to ${filename}`, isError: false });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setExportStatus({
        text: `No file was made (${reason}). Try again, or reload the page if it keeps failing.`,
        isError: true,
      });
    } finally {
      setExporting(null);
    }
  };

  const handleExportExcel = () => runExport('excel', () => exportReportWorkbook(report));
  const handleExportCsv = () =>
    runExport('csv', () => {
      const filename = buildExportCsvFilename();
      downloadCsvFile(buildSimulationCsv(filteredRows, tradeSpend), filename);
      return filename;
    });
  const handleExportDeck = () =>
    runExport('deck', () =>
      exportExecutiveDeck({
        ...report,
        retailerData: retailerChartData,
        selectedSku: selectedRow,
      }),
    );

  /* -------------------------------------------------------------------------
   * 3. RENDERED DASHBOARD
   *    Two zones on both tabs: inputs in the left rail, results on the right.
   *    The rail stays in view on desktop; on phones the discount slider does.
   * ------------------------------------------------------------------------- */
  const retailerPicker = (
    <RetailerPicker
      retailers={activeRetailers}
      selected={selectedRetailer}
      onSelect={setSelectedRetailer}
    />
  );

  return (
    <div className="min-h-screen bg-page font-sans text-ink">
      <header className="bg-brand text-brand-ink lg:sticky lg:top-0 lg:z-30">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 px-5 pt-2.5 sm:gap-x-6 lg:gap-x-10 lg:h-16 lg:px-8 lg:py-0">
          <h1 className="text-base font-bold font-stretch-87.5% sm:text-lg">
            Promo Lift &amp; Margin Simulator
          </h1>

          <div
            className="order-last flex w-full gap-6 lg:order-none lg:w-auto lg:self-stretch"
            role="tablist"
            aria-label="Workspace views"
          >
            {(
              [
                ['simulator', 'Simulator'],
                [
                  'planner',
                  savedScenarios.length > 0
                    ? `Optimizer & scenarios (${savedScenarios.length})`
                    : 'Optimizer & scenarios',
                ],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => handleChangeTab(tab)}
                className={`min-h-10 border-b-4 border-t-4 border-t-transparent text-[15px] transition-colors cursor-pointer ${
                  activeTab === tab
                    ? 'border-b-tag font-semibold'
                    : 'border-b-transparent text-brand-ink/80 hover:text-brand-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="ml-auto inline-flex min-h-10 min-w-10 items-center justify-center gap-2 text-sm font-medium cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={showExplainer}
            onClick={() => setShowExplainer((prev) => !prev)}
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2.5 text-sm font-medium cursor-pointer"
          >
            {/* Phones show a small icon, so the header stays two rows */}
            <BookOpen className="h-4 w-4 sm:hidden" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Explain This Stack</span>
            <span
              aria-hidden="true"
              className={`relative hidden sm:block h-5 w-9 shrink-0 rounded-full border border-brand-ink/70 transition-colors ${
                showExplainer ? 'bg-tag' : 'bg-transparent'
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full transition-transform ${
                  showExplainer ? 'translate-x-4 bg-tag-ink' : 'bg-brand-ink'
                }`}
              />
            </span>
          </button>
        </div>
      </header>

      {activeTab === 'planner' ? (
        <ScenarioPlannerTab
          skus={filteredSkus}
          retailerLabel={selectedRetailerLabel}
          retailerPicker={retailerPicker}
          currentDiscountPct={promoDiscountPct}
          currentTradeSpend={tradeSpend}
          constraints={constraints}
          onChangeConstraints={setConstraints}
          savedScenarios={savedScenarios}
          onSaveScenario={(scenario) => setSavedScenarios((prev) => [scenario, ...prev])}
          onDeleteScenario={(id) =>
            setSavedScenarios((prev) => prev.filter((item) => item.id !== id))
          }
          onLoadScenario={(discountPct, spend) => {
            setPromoDiscountPct(discountPct);
            setTradeSpend(spend);
            handleChangeTab('simulator');
          }}
          onApplyOptimalToSimulator={(avgDiscountPct, cappedSpend) => {
            setPromoDiscountPct(avgDiscountPct);
            setTradeSpend(cappedSpend);
            handleChangeTab('simulator');
          }}
        />
      ) : (
        <div className="lg:grid lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* "contents" on phones lets the discount slider stick for the whole page */}
          <aside
            aria-label="Promo inputs"
            className="contents lg:sticky lg:top-16 lg:block lg:h-[calc(100vh-4rem)] lg:overflow-y-auto lg:bg-rail lg:pb-6 [scrollbar-width:thin]"
          >
            <div className="flex items-center justify-between gap-3 bg-rail px-5 pt-5 lg:px-6">
              <div className="min-w-0 text-sm leading-snug">
                <div className="truncate font-semibold" title={customDataSource ?? undefined}>
                  {customDataSource ?? 'Sample data'}
                </div>
                <div className="text-steel">
                  {activeSkus.length} {customDataSource ? '' : 'synthetic '}
                  {activeSkus.length === 1 ? 'SKU' : 'SKUs'}
                  {customDataSource && (
                    <button
                      type="button"
                      onClick={handleRestoreSampleData}
                      className="block text-ink underline underline-offset-2 cursor-pointer"
                    >
                      Use sample data
                    </button>
                  )}
                </div>
              </div>
              <Button onClick={() => setShowImportModal(true)}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Import CSV
              </Button>
            </div>

            <div className="bg-rail px-5 pt-4 lg:px-6">
              <ShelfTag row={selectedRow} />
            </div>

            <div className="sticky top-0 z-20 border-b border-line bg-rail px-5 pb-3 pt-4 lg:static lg:border-0 lg:px-6 lg:pb-0">
              <RangeField
                id="discount-slider"
                label="Discount"
                value={promoDiscountPct}
                max={40}
                format={(value) => `${value}%`}
                valueText={verdict}
                onChange={setPromoDiscountPct}
              />
              <p className="mt-1 text-sm font-semibold lg:hidden" aria-hidden="true">
                {formatSignedCurrency(summary.netIncrementalProfit)} a week vs no promo
              </p>
            </div>

            <div className="space-y-5 bg-rail px-5 pb-6 pt-4 lg:px-6 lg:pb-0">
              <RangeField
                id="spend-slider"
                label="Trade spend"
                value={tradeSpend}
                max={15000}
                step={250}
                format={(value) => formatCurrency(value)}
                onChange={setTradeSpend}
                help={`One fixed cost for the ${summary.skuCount} ${summary.skuCount === 1 ? 'SKU' : 'SKUs'} in view.`}
              />
              {retailerPicker}
              <PresetList
                label="Quick scenarios"
                action={
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={isDefaultState}
                    className="inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-2 cursor-pointer disabled:invisible"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset
                  </button>
                }
                options={SIMULATION_PRESETS.map((preset) => ({
                  id: preset.id,
                  label: preset.label,
                  title: preset.summary,
                  detail: `${preset.discountPct}%, ${formatCurrency(preset.tradeSpend)}`,
                  isActive:
                    promoDiscountPct === preset.discountPct && tradeSpend === preset.tradeSpend,
                  onSelect: () => handleApplyPreset(preset),
                }))}
              />
            </div>
          </aside>

          <main id="overview" className="min-w-0 px-5 pb-16 pt-7 lg:px-12 lg:pt-10">
            <div className="mx-auto max-w-[1080px] space-y-14">
              <section aria-label="Result">
                <div className="flex flex-col items-start justify-between gap-x-10 gap-y-5 min-[1440px]:flex-row">
                  <div>
                    <h2 className="min-h-[3.12em] max-w-[26ch] sm:min-h-[2.08em] text-[clamp(2rem,4vw,3rem)] font-extrabold leading-[1.04] [word-spacing:0.06em] font-stretch-75% [text-wrap:balance]">
                      {verdict}
                    </h2>
                    {summary.totalRoiPct !== null && (
                      <p className="mt-4 max-w-[62ch] text-lg leading-snug text-steel min-[1440px]:text-base min-[1600px]:text-lg">
                        That is a {formatPercent(summary.totalRoiPct)} return on{' '}
                        {formatCurrency(summary.totalPromoInvestment)} of total promo cost, for{' '}
                        {selectedRetailer === 'All' ? 'all retailers' : selectedRetailer}.
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 min-[1440px]:text-right">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => void handleExportExcel()}
                        disabled={exporting !== null}
                        title="Formatted report with tabs and live formulas"
                      >
                        <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                        Export Excel
                      </Button>
                      <Button
                        onClick={() => void handleExportCsv()}
                        disabled={exporting !== null}
                        title="Plain data, one row per SKU, for Power BI or to load back in here"
                      >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        Export CSV
                      </Button>
                      <Button
                        variant="primary"
                        onClick={() => void handleExportDeck()}
                        disabled={exporting !== null}
                        title="PowerPoint slides"
                      >
                        <Presentation className="h-4 w-4" aria-hidden="true" />
                        Export deck
                      </Button>
                    </div>
                    <p
                      role="status"
                      className={`mt-2 min-h-5 text-[13px] ${exportStatus?.isError ? 'text-loss' : 'text-steel'}`}
                    >
                      {exporting ? 'Making the file...' : exportStatus?.text}
                    </p>
                  </div>
                </div>
              </section>

              <ProfitCurve
                skus={filteredSkus}
                tradeSpend={tradeSpend}
                discountPct={promoDiscountPct}
                onChangeDiscount={setPromoDiscountPct}
              />

              <section className="grid gap-x-14 gap-y-10 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div>
                  <SectionHeading title="What changes in a week" />
                  <CompareTable
                    beforeLabel="No promo"
                    afterLabel={`${promoDiscountPct}% off`}
                    rows={[
                      {
                        label: 'Units sold',
                        before: formatInteger(summary.baselineUnits),
                        after: formatInteger(summary.promoUnits),
                        change: `${formatSignedInteger(summary.incrementalUnits)} (${formatSignedPercent(summary.unitLiftPct, 1)})`,
                      },
                      {
                        label: 'Gross revenue',
                        before: formatCurrency(summary.baselineRevenue),
                        after: formatCurrency(summary.promoRevenue),
                        change: formatSignedCurrency(summary.revenueDelta),
                        tone: summary.revenueDelta >= 0 ? 'gain' : 'loss',
                      },
                      {
                        label: 'Gross profit after trade spend',
                        before: formatCurrency(summary.baselineGrossProfit),
                        after: formatCurrency(summary.promoGrossProfitAfterSpend),
                        change: formatSignedCurrency(summary.netIncrementalProfit),
                        tone: summary.netIncrementalProfit >= 0 ? 'gain' : 'loss',
                      },
                      {
                        label: 'Margin after trade spend',
                        before: formatPercent(summary.baselineMarginPct),
                        after: formatPercent(summary.promoMarginPct),
                        change: `${marginDeltaPts > 0 ? '+' : ''}${marginDeltaPts.toFixed(1)} pts`,
                        tone: marginDeltaPts >= 0 ? 'gain' : 'loss',
                      },
                    ]}
                  />
                </div>

                <div>
                  <SectionHeading title="Profit bridge" />
                  <dl className="text-[15px] tabular-nums">
                    {(
                      [
                        [
                          'Incremental gross profit',
                          formatSignedCurrency(summary.incrementalGrossProfitBeforeSpend),
                        ],
                        [
                          'Fixed trade spend',
                          summary.tradeSpend > 0 ? `-${formatCurrency(summary.tradeSpend)}` : '$0',
                        ],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-4 py-2">
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-4 border-t-2 border-ink py-2 font-bold">
                      <dt>Net incremental profit</dt>
                      <dd className={summary.netIncrementalProfit >= 0 ? 'text-gain' : 'text-loss'}>
                        {formatSignedCurrency(summary.netIncrementalProfit)}
                      </dd>
                    </div>
                    <div className="mt-3 flex justify-between gap-4 py-1.5">
                      <dt>ROI on total promo cost</dt>
                      <dd className="font-semibold">
                        {summary.totalRoiPct === null
                          ? 'N/A'
                          : formatSignedPercent(summary.totalRoiPct, 1)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1.5 text-steel">
                      <dt>ROI on fixed spend only</dt>
                      <dd>
                        {summary.roiPct === null ? 'N/A' : formatSignedPercent(summary.roiPct, 1)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-sm leading-snug text-steel">
                    Total promo cost is {formatCurrency(summary.totalPromoInvestment)}:{' '}
                    {formatCurrency(summary.markdownCost)} in price discounts, already counted in
                    the gross profit above, plus fixed trade spend.
                  </p>
                </div>
              </section>

              <RetailerRevenueChart
                data={retailerChartData}
                selectedRetailer={selectedRetailer}
                onSelectRetailer={setSelectedRetailer}
              />

              <MarginSensitivityChart
                skus={filteredSkus}
                selectedSkuKey={visibleSkuKey}
                onSelectSkuKey={setSelectedSkuKey}
                activeDiscountPct={promoDiscountPct}
              />

              <SkuTable
                rows={filteredRows}
                activeDiscountPct={promoDiscountPct}
                selectedRetailerLabel={selectedRetailerLabel}
                selectedSkuKey={visibleSkuKey}
                onSelectSkuKey={setSelectedSkuKey}
              />

              <details className="border-t border-line pt-4 text-[15px]">
                <summary className="w-fit font-semibold cursor-pointer">
                  How the numbers are worked out
                </summary>
                <ul className="mt-3 space-y-1.5 text-steel">
                  <li>Promo units = everyday units × (1 + discount % × elasticity)</li>
                  <li>Gross profit = promo units × (promo price − unit cost)</li>
                  <li>Net incremental profit = extra gross profit − fixed trade spend</li>
                  <li>
                    ROI on total promo cost = net incremental profit ÷ (price discounts + fixed
                    trade spend)
                  </li>
                </ul>
              </details>

              <p className="text-sm text-steel">
                {customDataSource
                  ? 'Your file is read in this browser tab only. Nothing is uploaded.'
                  : 'All sample data is synthetic. Everything runs in this browser tab.'}
              </p>
            </div>
          </main>
        </div>
      )}

      <DataImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImportSkus={handleImportSkus}
        isUsingCustomData={customDataSource !== null}
        onRestoreSampleData={handleRestoreSampleData}
      />

      <StackExplainerDrawer isOpen={showExplainer} onClose={() => setShowExplainer(false)} />
    </div>
  );
}
