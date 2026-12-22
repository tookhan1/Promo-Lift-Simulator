/**
 * ============================================================================
 * EXECUTIVE DECK EXPORTER: src/utils/exportDeck.ts
 * ============================================================================
 * Generates a real, editable 5-slide widescreen (.pptx) PowerPoint executive
 * summary deck completely client-side using `pptxgenjs` — zero server calls,
 * zero external APIs, zero API keys required.
 *
 * Slide Outline (16:9 widescreen, dark slate executive palette):
 *   1. Executive Cover (title, active scenario parameters, data source & date)
 *   2. KPI Summary, Profit Bridge & Auto-Generated Takeaways
 *   3. Retailer Revenue Comparison (native editable PowerPoint clustered bar chart)
 *   4. Price Elasticity & Margin Curve (native editable PowerPoint line chart)
 *   5. SKU-Level Breakdown Table (top SKUs + totals row)
 */

import PptxGenJS from 'pptxgenjs';
import { type SKU } from '../data/skus.ts';
import {
  buildSkuSensitivityCurve,
  calculateSkuRow,
  formatCurrency,
  formatInteger,
  formatPercent,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
  getDiscountThresholds,
  type PortfolioSummary,
  type RetailerComparison,
  type SkuSimulationRow,
} from './promoMath.ts';

/** Color palette aligned with the simulator's dark slate UI (hex without "#") */
const COLORS = {
  canvas: '0B1120',      // Deep slate background
  surface: '131C2E',     // Elevated card / panel surface
  surfaceAlt: '0F172A',  // Table alternating / header shade
  border: '334155',      // Crisp hairline borders
  textPrimary: 'F1F5F9', // Primary white-slate text
  textSecondary: 'CBD5E1',
  textMuted: '94A3B8',
  sky: '38BDF8',         // Primary promo accent
  emerald: '34D399',     // Positive lift / ROI
  amber: 'FBBF24',       // Trade spend / margin shift
  rose: 'FB7185',        // Negative profit / ROI
  slateBar: '64748B',    // Baseline bar fill
};

const FONT = 'Calibri';

export interface ExportDeckOptions {
  /** Filtered SKU rows feeding KPIs and the SKU table */
  rows: SkuSimulationRow[];
  /** Portfolio-level KPI summary */
  summary: PortfolioSummary;
  /** All retailers grouped (matches the dashboard bar chart) */
  retailerData: RetailerComparison[];
  /** Selected SKU for Slide 4 Price Elasticity & Margin curve */
  selectedSku: SKU;
  retailerLabel: string;
  discountPct: number;
  tradeSpend: number;
  /** Null when using built-in synthetic sample data */
  customDataSource: string | null;
}

/** Local YYYY-MM-DD date stamp matching the CSV export filename convention */
function getLocalDateStamp(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Standardized, client-friendly Title Case filename matching CSV exports */
export function buildExportDeckFilename(
  retailerLabel: string,
  discountPct: number,
  tradeSpend: number,
  date: Date = new Date()
): string {
  const dateStamp = getLocalDateStamp(date);
  const cleanRetailer = retailerLabel
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('_')
    .replace(/[^A-Za-z0-9_]/g, '');

  return `CPG_Promo_Simulator_Executive_Deck_${cleanRetailer || 'All_Retailers'}_${discountPct}Pct_Discount_${Math.round(tradeSpend)}_Trade_Spend_${dateStamp}.pptx`;
}

/** Adds consistent dark background, subtle header title, and quiet footer */
function applyContentChrome(
  slide: PptxGenJS.Slide,
  title: string,
  subtitle: string,
  slideNumber: number,
  totalSlides: number,
  dateStamp: string
): void {
  slide.background = { color: COLORS.canvas };

  // Slide title & concise subtitle
  slide.addText(title, {
    x: 0.55,
    y: 0.34,
    w: 8.9,
    h: 0.42,
    fontFace: FONT,
    fontSize: 20,
    bold: true,
    color: COLORS.textPrimary,
    margin: 0,
  });

  slide.addText(subtitle, {
    x: 0.55,
    y: 0.74,
    w: 8.9,
    h: 0.28,
    fontFace: FONT,
    fontSize: 10.5,
    color: COLORS.textMuted,
    margin: 0,
  });

  // Subtle horizontal divider under header
  slide.addShape('rect', {
    x: 0.55,
    y: 1.07,
    w: 8.9,
    h: 0.015,
    fill: { color: COLORS.border },
    line: { color: COLORS.border, width: 0 },
  });

  // Quiet footer
  slide.addText(`CPG Promo Lift & Margin Simulator  ·  Exported ${dateStamp}`, {
    x: 0.55,
    y: 5.26,
    w: 7.2,
    h: 0.24,
    fontFace: FONT,
    fontSize: 8.5,
    color: COLORS.textMuted,
    margin: 0,
  });

  slide.addText(`${slideNumber} / ${totalSlides}`, {
    x: 8.45,
    y: 5.26,
    w: 1.0,
    h: 0.24,
    align: 'right',
    fontFace: FONT,
    fontSize: 8.5,
    color: COLORS.textMuted,
    margin: 0,
  });
}

/** Deterministic executive headline derived directly from the live math */
function buildExecutiveHeadline(
  summary: PortfolioSummary,
  discountPct: number,
  retailerLabel: string
): string {
  const scope = retailerLabel === 'All Retailers' ? 'Portfolio' : retailerLabel;
  if (summary.totalRoiPct === null) {
    return `${discountPct}% promo on ${scope} lifts volume ${formatSignedPercent(summary.unitLiftPct, 1)} with $0 trade spend`;
  }
  if (summary.totalRoiPct >= 0) {
    return `${discountPct}% promo on ${scope} adds ${formatSignedCurrency(summary.revenueDelta)} revenue at ${formatSignedPercent(summary.totalRoiPct, 1)} ROI`;
  }
  return `${discountPct}% promo on ${scope} grows revenue ${formatSignedCurrency(summary.revenueDelta)}, but ROI turns ${formatSignedPercent(summary.totalRoiPct, 1)}`;
}

/** Generates and triggers download of the 5-slide PowerPoint executive summary */
export async function exportExecutiveDeck(options: ExportDeckOptions): Promise<string> {
  const {
    rows,
    summary,
    retailerData,
    selectedSku,
    retailerLabel,
    discountPct,
    tradeSpend,
    customDataSource,
  } = options;

  const dateStamp = getLocalDateStamp();
  const totalSlides = 5;
  const pptx = new PptxGenJS();

  pptx.layout = 'LAYOUT_16x9'; // 10" x 5.625"
  pptx.author = 'CPG Promo Lift & Margin Simulator';
  pptx.subject = `Trade Promotion Executive Summary — ${retailerLabel}`;
  pptx.title = `CPG Promo Executive Summary (${discountPct}% Discount · ${formatCurrency(tradeSpend)} Spend)`;

  /* -------------------------------------------------------------------------
   * SLIDE 1: EXECUTIVE COVER
   * ------------------------------------------------------------------------- */
  const cover = pptx.addSlide();
  cover.background = { color: COLORS.canvas };

  // Clean sky accent bar across the top edge
  cover.addShape('rect', {
    x: 0,
    y: 0,
    w: 10,
    h: 0.1,
    fill: { color: COLORS.sky },
    line: { color: COLORS.sky, width: 0 },
  });

  cover.addText('EXECUTIVE TRADE PROMOTION SUMMARY', {
    x: 0.7,
    y: 1.35,
    w: 8.6,
    h: 0.3,
    fontFace: FONT,
    fontSize: 10,
    bold: true,
    color: COLORS.sky,
    charSpacing: 1.5,
    margin: 0,
  });

  cover.addText('CPG Promo Lift &\nMargin Simulator', {
    x: 0.7,
    y: 1.72,
    w: 8.6,
    h: 1.45,
    fontFace: FONT,
    fontSize: 40,
    bold: true,
    color: COLORS.textPrimary,
    margin: 0,
    lineSpacingMultiple: 1.08,
  });

  cover.addText(
    `Scenario snapshot for ${retailerLabel} · ${discountPct}% promotional discount and ${formatCurrency(tradeSpend)} fixed trade spend`,
    {
      x: 0.7,
      y: 3.28,
      w: 8.2,
      h: 0.45,
      fontFace: FONT,
      fontSize: 14,
      color: COLORS.textSecondary,
      margin: 0,
    }
  );

  // Clean horizontal metadata bar near the bottom of the cover
  cover.addShape('roundRect', {
    x: 0.7,
    y: 4.18,
    w: 8.6,
    h: 0.86,
    rectRadius: 0.08,
    fill: { color: COLORS.surface },
    line: { color: COLORS.border, width: 0.75 },
  });

  const coverMeta = [
    { label: 'Retailer Scope', value: retailerLabel },
    { label: 'Active Discount', value: `${discountPct}%` },
    { label: 'Fixed Trade Spend', value: formatCurrency(tradeSpend) },
    { label: 'SKUs Analyzed', value: `${summary.skuCount}` },
    { label: 'Report Date', value: dateStamp },
  ];

  coverMeta.forEach((item, idx) => {
    const colW = 8.6 / coverMeta.length;
    const x = 0.7 + idx * colW + 0.16;
    cover.addText(item.label, {
      x,
      y: 4.33,
      w: colW - 0.25,
      h: 0.22,
      fontFace: FONT,
      fontSize: 8.5,
      color: COLORS.textMuted,
      margin: 0,
    });
    cover.addText(item.value, {
      x,
      y: 4.55,
      w: colW - 0.25,
      h: 0.34,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: COLORS.textPrimary,
      margin: 0,
    });
  });

  const dataLabel = customDataSource
    ? `Source: Uploaded CSV (${customDataSource})`
    : 'Source: Synthetic sample CPG dataset (Walmart, Target, Kroger)';
  cover.addText(dataLabel, {
    x: 0.7,
    y: 5.22,
    w: 8.6,
    h: 0.25,
    fontFace: FONT,
    fontSize: 8.5,
    color: COLORS.textMuted,
    margin: 0,
  });

  /* -------------------------------------------------------------------------
   * SLIDE 2: KPI SUMMARY, PROFIT BRIDGE & KEY TAKEAWAYS
   * ------------------------------------------------------------------------- */
  const slide2 = pptx.addSlide();
  applyContentChrome(
    slide2,
    buildExecutiveHeadline(summary, discountPct, retailerLabel),
    `Portfolio KPIs and weekly gross profit reconciliation for ${retailerLabel} (${summary.skuCount} SKUs)`,
    2,
    totalSlides,
    dateStamp
  );

  const marginDeltaPts = summary.promoMarginPct - summary.baselineMarginPct;
  const kpiCards = [
    {
      label: 'Incremental Units',
      value: formatSignedInteger(summary.incrementalUnits),
      sub: `${formatSignedPercent(summary.unitLiftPct, 1)} lift vs ${formatInteger(summary.baselineUnits)} base`,
      accent: summary.incrementalUnits > 0 ? COLORS.emerald : COLORS.textPrimary,
    },
    {
      label: 'Gross Revenue (Promo)',
      value: formatCurrency(summary.promoRevenue),
      sub: `${formatSignedCurrency(summary.revenueDelta)} vs ${formatCurrency(summary.baselineRevenue)}`,
      accent: summary.revenueDelta >= 0 ? COLORS.textPrimary : COLORS.rose,
    },
    {
      label: 'Promo Margin % (Net)',
      value: formatPercent(summary.promoMarginPct),
      sub: `${marginDeltaPts > 0 ? '+' : ''}${marginDeltaPts.toFixed(1)} pts vs ${formatPercent(summary.baselineMarginPct)} base`,
      accent: summary.promoMarginPct < 0 ? COLORS.rose : COLORS.textPrimary,
    },
    {
      label: 'ROI on Total Promo Cost',
      value:
        summary.totalRoiPct === null ? 'N/A' : formatSignedPercent(summary.totalRoiPct, 1),
      sub:
        summary.roiPct === null
          ? 'No fixed trade spend entered'
          : `${formatSignedPercent(summary.roiPct, 1)} on fixed spend only`,
      accent:
        summary.totalRoiPct === null
          ? COLORS.textSecondary
          : summary.totalRoiPct >= 0
            ? COLORS.emerald
            : COLORS.rose,
    },
  ];

  kpiCards.forEach((card, idx) => {
    const gap = 0.2;
    const cardW = (8.9 - gap * 3) / 4;
    const x = 0.55 + idx * (cardW + gap);

    slide2.addShape('roundRect', {
      x,
      y: 1.32,
      w: cardW,
      h: 1.24,
      rectRadius: 0.08,
      fill: { color: COLORS.surface },
      line: { color: COLORS.border, width: 0.75 },
    });

    slide2.addText(card.label, {
      x: x + 0.16,
      y: 1.48,
      w: cardW - 0.32,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9.5,
      color: COLORS.textMuted,
      margin: 0,
    });

    slide2.addText(card.value, {
      x: x + 0.16,
      y: 1.74,
      w: cardW - 0.32,
      h: 0.42,
      fontFace: FONT,
      fontSize: 22,
      bold: true,
      color: card.accent,
      margin: 0,
    });

    slide2.addText(card.sub, {
      x: x + 0.16,
      y: 2.2,
      w: cardW - 0.32,
      h: 0.26,
      fontFace: FONT,
      fontSize: 8.5,
      color: COLORS.textSecondary,
      margin: 0,
    });
  });

  // Left panel: Weekly Profit Bridge Table
  slide2.addText('Weekly Profit Bridge', {
    x: 0.55,
    y: 2.82,
    w: 4.5,
    h: 0.3,
    fontFace: FONT,
    fontSize: 12,
    bold: true,
    color: COLORS.textPrimary,
    margin: 0,
  });

  const bridgeRows: PptxGenJS.TableRow[] = [
    [
      {
        text: 'P&L Line Item',
        options: {
          bold: true,
          fill: { color: COLORS.surfaceAlt },
          color: COLORS.textMuted,
          fontSize: 9.5,
        },
      },
      {
        text: 'USD',
        options: {
          bold: true,
          align: 'right',
          fill: { color: COLORS.surfaceAlt },
          color: COLORS.textMuted,
          fontSize: 9.5,
        },
      },
    ],
    [
      { text: 'Baseline Gross Profit', options: { color: COLORS.textSecondary } },
      {
        text: formatCurrency(summary.baselineGrossProfit),
        options: { align: 'right', color: COLORS.textPrimary },
      },
    ],
    [
      {
        text: 'Incremental Gross Profit (Before Spend)',
        options: { color: COLORS.textSecondary },
      },
      {
        text: formatSignedCurrency(summary.incrementalGrossProfitBeforeSpend),
        options: {
          align: 'right',
          color:
            summary.incrementalGrossProfitBeforeSpend >= 0
              ? COLORS.emerald
              : COLORS.rose,
        },
      },
    ],
    [
      { text: 'Less: Fixed Trade Spend', options: { color: COLORS.textSecondary } },
      {
        text: summary.tradeSpend > 0 ? `-${formatCurrency(summary.tradeSpend)}` : '$0',
        options: { align: 'right', color: COLORS.amber },
      },
    ],
    [
      {
        text: 'Net Incremental Profit',
        options: {
          bold: true,
          fill: { color: COLORS.surfaceAlt },
          color: COLORS.textPrimary,
        },
      },
      {
        text: formatSignedCurrency(summary.netIncrementalProfit),
        options: {
          bold: true,
          align: 'right',
          fill: { color: COLORS.surfaceAlt },
          color: summary.netIncrementalProfit >= 0 ? COLORS.emerald : COLORS.rose,
        },
      },
    ],
  ];

  slide2.addTable(bridgeRows, {
    x: 0.55,
    y: 3.16,
    w: 4.85,
    colW: [3.4, 1.45],
    rowH: 0.36,
    fontFace: FONT,
    fontSize: 10,
    fill: { color: COLORS.surface },
    border: { type: 'solid', color: COLORS.border, pt: 0.5 },
    valign: 'middle',
    margin: [4, 8, 4, 8],
  });

  // Right panel: Key Takeaways (100% deterministic math)
  slide2.addShape('roundRect', {
    x: 5.65,
    y: 2.82,
    w: 3.8,
    h: 2.15,
    rectRadius: 0.08,
    fill: { color: COLORS.surface },
    line: { color: COLORS.border, width: 0.75 },
  });

  slide2.addText('Key Takeaways', {
    x: 5.86,
    y: 2.98,
    w: 3.4,
    h: 0.3,
    fontFace: FONT,
    fontSize: 12,
    bold: true,
    color: COLORS.textPrimary,
    margin: 0,
  });

  const topSku =
    rows.length > 0
      ? [...rows].sort((a, b) => b.revenueLift - a.revenueLift)[0]
      : null;

  const takeaways: string[] = [
    topSku
      ? `Top revenue driver: ${topSku.name} (${topSku.retailer}) contributes ${formatSignedCurrency(topSku.revenueLift)} in weekly lift.`
      : 'No SKUs match the active filter.',
    `Margin shifts ${marginDeltaPts >= 0 ? '+' : ''}${marginDeltaPts.toFixed(1)} pts (from ${formatPercent(summary.baselineMarginPct)} to ${formatPercent(summary.promoMarginPct)} net of trade spend).`,
    summary.tradeSpend > 0
      ? `Total promo cost is ${formatCurrency(summary.totalPromoInvestment)}: ${formatCurrency(summary.markdownCost)} in discounts plus ${formatCurrency(summary.tradeSpend)} fixed spend. Fixed spend breaks even at ${formatCurrency(Math.max(0, summary.incrementalGrossProfitBeforeSpend))}.`
      : `Price discounts cost ${formatCurrency(summary.markdownCost)}. No fixed trade spend was entered.`,
  ];

  slide2.addText(
    takeaways.map((text) => ({
      text,
      options: { bullet: true, breakLine: true, paraSpaceAfter: 8 },
    })),
    {
      x: 5.86,
      y: 3.34,
      w: 3.4,
      h: 1.5,
      fontFace: FONT,
      fontSize: 9.75,
      color: COLORS.textSecondary,
      valign: 'top',
      margin: 0,
    }
  );

  /* -------------------------------------------------------------------------
   * SLIDE 3: RETAILER REVENUE COMPARISON (NATIVE EDITABLE BAR CHART)
   * ------------------------------------------------------------------------- */
  const slide3 = pptx.addSlide();
  applyContentChrome(
    slide3,
    'Baseline vs. Promo Revenue by Retailer',
    `Weekly gross revenue across ${retailerData.length} retail account${retailerData.length === 1 ? '' : 's'} at ${discountPct}% simulated discount`,
    3,
    totalSlides,
    dateStamp
  );

  const barChartSeries = [
    {
      name: 'Baseline Revenue',
      labels: retailerData.map((r) => r.retailer),
      values: retailerData.map((r) => Math.round(r.baselineRevenue)),
    },
    {
      name: 'Promo Revenue',
      labels: retailerData.map((r) => r.retailer),
      values: retailerData.map((r) => Math.round(r.promoRevenue)),
    },
  ];

  slide3.addChart(pptx.ChartType.bar, barChartSeries, {
    x: 0.5,
    y: 1.28,
    w: 5.45,
    h: 3.7,
    barDir: 'col',
    barGrouping: 'clustered',
    chartColors: [COLORS.slateBar, COLORS.sky],
    showLegend: true,
    legendPos: 't',
    legendColor: COLORS.textSecondary,
    legendFontFace: FONT,
    legendFontSize: 9.5,
    catAxisLabelColor: COLORS.textSecondary,
    catAxisLabelFontFace: FONT,
    catAxisLabelFontSize: 10,
    valAxisLabelColor: COLORS.textMuted,
    valAxisLabelFontFace: FONT,
    valAxisLabelFontSize: 8.5,
    valAxisLabelFormatCode: '$#,##0',
    valGridLine: { color: COLORS.border, size: 0.5 },
    catGridLine: { style: 'none' },
    chartArea: { fill: { color: COLORS.surface }, border: { color: COLORS.border, pt: 0.75 } },
    plotArea: { fill: { color: COLORS.surface } },
    showValue: false,
  });

  // Companion summary table on the right (capped neatly for very wide CSVs)
  const retailerTableRows: PptxGenJS.TableRow[] = [
    [
      {
        text: 'Retailer',
        options: {
          bold: true,
          fill: { color: COLORS.surfaceAlt },
          color: COLORS.textMuted,
          fontSize: 8.5,
        },
      },
      {
        text: 'Base Rev',
        options: {
          bold: true,
          align: 'right',
          fill: { color: COLORS.surfaceAlt },
          color: COLORS.textMuted,
          fontSize: 8.5,
        },
      },
      {
        text: 'Promo Rev',
        options: {
          bold: true,
          align: 'right',
          fill: { color: COLORS.surfaceAlt },
          color: COLORS.textMuted,
          fontSize: 8.5,
        },
      },
      {
        text: 'Lift $',
        options: {
          bold: true,
          align: 'right',
          fill: { color: COLORS.surfaceAlt },
          color: COLORS.textMuted,
          fontSize: 8.5,
        },
      },
    ],
    ...retailerData.slice(0, 8).map((item) => [
      { text: item.retailer, options: { color: COLORS.textPrimary } },
      {
        text: formatCurrency(item.baselineRevenue),
        options: { align: 'right' as const, color: COLORS.textSecondary },
      },
      {
        text: formatCurrency(item.promoRevenue),
        options: { align: 'right' as const, color: COLORS.sky },
      },
      {
        text: formatSignedCurrency(item.revenueLift),
        options: {
          align: 'right' as const,
          color: item.revenueLift >= 0 ? COLORS.emerald : COLORS.rose,
        },
      },
    ]),
  ];

  slide3.addText('Retailer Summary', {
    x: 6.18,
    y: 1.28,
    w: 3.25,
    h: 0.28,
    fontFace: FONT,
    fontSize: 11.5,
    bold: true,
    color: COLORS.textPrimary,
    margin: 0,
  });

  slide3.addTable(retailerTableRows, {
    x: 6.18,
    y: 1.62,
    w: 3.27,
    colW: [1.05, 0.74, 0.76, 0.72],
    rowH: 0.34,
    fontFace: FONT,
    fontSize: 8.5,
    fill: { color: COLORS.surface },
    border: { type: 'solid', color: COLORS.border, pt: 0.5 },
    valign: 'middle',
    margin: [3, 5, 3, 5],
  });

  /* -------------------------------------------------------------------------
   * SLIDE 4: PRICE ELASTICITY & MARGIN CURVE (NATIVE EDITABLE LINE CHART)
   * ------------------------------------------------------------------------- */
  const slide4 = pptx.addSlide();
  const skuCurve = buildSkuSensitivityCurve(selectedSku, 5, 40);
  const currentSkuRow = calculateSkuRow(selectedSku, discountPct);
  const { zeroMarginDiscountPct, breakEvenDiscountPct } = getDiscountThresholds(selectedSku);

  applyContentChrome(
    slide4,
    `Price Elasticity Curve: ${selectedSku.name}`,
    `${selectedSku.id} · ${selectedSku.retailer} · Gross margin % across 0%–40% discount (before portfolio trade spend)`,
    4,
    totalSlides,
    dateStamp
  );

  const lineSeries = [
    {
      name: 'Gross Margin %',
      labels: skuCurve.map((pt) => `${pt.discountPct}%`),
      values: skuCurve.map((pt) => Number(pt.marginPct.toFixed(1))),
    },
    {
      name: 'Zero Margin (0%)',
      labels: skuCurve.map((pt) => `${pt.discountPct}%`),
      values: skuCurve.map(() => 0),
    },
  ];

  slide4.addChart(pptx.ChartType.line, lineSeries, {
    x: 0.5,
    y: 1.28,
    w: 6.1,
    h: 3.7,
    chartColors: [COLORS.sky, COLORS.slateBar],
    lineSize: 2.5,
    lineDataSymbol: 'circle',
    lineDataSymbolSize: 6,
    showLegend: true,
    legendPos: 't',
    legendColor: COLORS.textSecondary,
    legendFontFace: FONT,
    legendFontSize: 9.5,
    catAxisLabelColor: COLORS.textSecondary,
    catAxisLabelFontFace: FONT,
    catAxisLabelFontSize: 9.5,
    valAxisLabelColor: COLORS.textMuted,
    valAxisLabelFontFace: FONT,
    valAxisLabelFontSize: 8.5,
    valAxisLabelFormatCode: '0"%"',
    valGridLine: { color: COLORS.border, size: 0.5 },
    catGridLine: { style: 'none' },
    chartArea: { fill: { color: COLORS.surface }, border: { color: COLORS.border, pt: 0.75 } },
    plotArea: { fill: { color: COLORS.surface } },
  });

  // Right-hand SKU Economics & Formula Card
  slide4.addShape('roundRect', {
    x: 6.82,
    y: 1.28,
    w: 2.63,
    h: 2.45,
    rectRadius: 0.08,
    fill: { color: COLORS.surface },
    line: { color: COLORS.border, width: 0.75 },
  });

  slide4.addText('Selected SKU Economics', {
    x: 7.0,
    y: 1.44,
    w: 2.3,
    h: 0.26,
    fontFace: FONT,
    fontSize: 11,
    bold: true,
    color: COLORS.textPrimary,
    margin: 0,
  });

  const econLines = [
    ['Base Price', formatCurrency(selectedSku.basePrice, true), COLORS.textPrimary],
    ['Unit Cost', formatCurrency(selectedSku.unitCost, true), COLORS.textSecondary],
    ['Elasticity', `${selectedSku.liftMultiplier.toFixed(1)}x`, COLORS.sky],
    [
      `Margin @ ${discountPct}%`,
      formatPercent(currentSkuRow.promoMarginPctBeforeSpend),
      currentSkuRow.promoMarginPctBeforeSpend < 0 ? COLORS.rose : COLORS.emerald,
    ],
    ['Zero-Margin Disc.', `${zeroMarginDiscountPct.toFixed(1)}%`, COLORS.textSecondary],
    [
      'Break-Even Disc.*',
      breakEvenDiscountPct === null ? 'None' : `${breakEvenDiscountPct.toFixed(1)}%`,
      COLORS.amber,
    ],
  ];

  econLines.forEach(([label, val, color], idx) => {
    const y = 1.8 + idx * 0.3;
    slide4.addText(label, {
      x: 7.0,
      y,
      w: 1.35,
      h: 0.26,
      fontFace: FONT,
      fontSize: 9.5,
      color: COLORS.textMuted,
      margin: 0,
    });
    slide4.addText(val, {
      x: 8.32,
      y,
      w: 0.95,
      h: 0.26,
      align: 'right',
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color,
      margin: 0,
    });
  });

  // Compact formula note card
  slide4.addShape('roundRect', {
    x: 6.82,
    y: 3.9,
    w: 2.63,
    h: 1.08,
    rectRadius: 0.08,
    fill: { color: COLORS.surfaceAlt },
    line: { color: COLORS.border, width: 0.75 },
  });

  slide4.addText('Model Formulas', {
    x: 7.0,
    y: 4.04,
    w: 2.3,
    h: 0.24,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: COLORS.textPrimary,
    margin: 0,
  });

  slide4.addText(
    'Lift % = Discount % × Elasticity\nPromo Units = Base × (1 + Lift %)\n*vs no promo: Margin % − 1 ÷ Elasticity',
    {
      x: 7.0,
      y: 4.3,
      w: 2.3,
      h: 0.6,
      fontFace: FONT,
      fontSize: 8.2,
      color: COLORS.textSecondary,
      margin: 0,
      lineSpacingMultiple: 1.25,
    }
  );

  /* -------------------------------------------------------------------------
   * SLIDE 5: SKU-LEVEL BREAKDOWN TABLE
   * ------------------------------------------------------------------------- */
  const slide5 = pptx.addSlide();
  const maxTableRows = 10;
  const sortedByRev = [...rows].sort((a, b) => b.promoRevenue - a.promoRevenue);
  const shownRows = sortedByRev.slice(0, maxTableRows);
  const isTruncated = rows.length > maxTableRows;

  applyContentChrome(
    slide5,
    'SKU-Level Breakdown',
    isTruncated
      ? `Top ${maxTableRows} of ${rows.length} SKUs by promo revenue (${retailerLabel} · ${discountPct}% discount). Use CSV export for all rows.`
      : `${rows.length} SKU${rows.length === 1 ? '' : 's'} at ${discountPct}% simulated promo discount. Margin % is before portfolio trade spend.`,
    5,
    totalSlides,
    dateStamp
  );

  const headerStyle = {
    bold: true,
    fill: { color: COLORS.surfaceAlt },
    color: COLORS.textMuted,
    fontSize: 8,
  };

  const skuTableRows: PptxGenJS.TableRow[] = [
    [
      { text: 'SKU', options: headerStyle },
      { text: 'Retailer', options: headerStyle },
      { text: 'Base', options: { ...headerStyle, align: 'right' } },
      { text: 'Promo', options: { ...headerStyle, align: 'right' } },
      { text: 'Cost', options: { ...headerStyle, align: 'right' } },
      { text: 'Elast.', options: { ...headerStyle, align: 'right' } },
      { text: 'Base Units', options: { ...headerStyle, align: 'right' } },
      { text: 'Promo Units', options: { ...headerStyle, align: 'right' } },
      { text: 'Promo Rev', options: { ...headerStyle, align: 'right' } },
      { text: 'Margin %', options: { ...headerStyle, align: 'right' } },
    ],
    ...shownRows.map((row, idx) => {
      const rowFill = { color: idx % 2 === 0 ? COLORS.surface : COLORS.surfaceAlt };
      return [
        { text: row.name, options: { fill: rowFill, color: COLORS.textPrimary } },
        { text: row.retailer, options: { fill: rowFill, color: COLORS.textSecondary } },
        {
          text: formatCurrency(row.basePrice, true),
          options: { align: 'right' as const, fill: rowFill, color: COLORS.textSecondary },
        },
        {
          text: formatCurrency(row.promoPrice, true),
          options: { align: 'right' as const, fill: rowFill, color: COLORS.sky },
        },
        {
          text: formatCurrency(row.unitCost, true),
          options: { align: 'right' as const, fill: rowFill, color: COLORS.textMuted },
        },
        {
          text: `${row.liftMultiplier.toFixed(1)}x`,
          options: { align: 'right' as const, fill: rowFill, color: COLORS.textSecondary },
        },
        {
          text: formatInteger(row.baselineWeeklyUnits),
          options: { align: 'right' as const, fill: rowFill, color: COLORS.textSecondary },
        },
        {
          text: formatInteger(row.promoUnits),
          options: { align: 'right' as const, fill: rowFill, color: COLORS.textPrimary },
        },
        {
          text: formatCurrency(row.promoRevenue),
          options: { align: 'right' as const, fill: rowFill, color: COLORS.textPrimary },
        },
        {
          text: formatPercent(row.promoMarginPctBeforeSpend),
          options: {
            align: 'right' as const,
            fill: rowFill,
            color: row.promoMarginPctBeforeSpend < 0 ? COLORS.rose : COLORS.emerald,
          },
        },
      ];
    }),
  ];

  // Add portfolio totals row matching the on-screen SKU table
  const weightedMarginBeforeSpend =
    summary.promoRevenue > 0
      ? (summary.promoGrossProfitBeforeSpend / summary.promoRevenue) * 100
      : 0;

  const totalStyle = {
    bold: true,
    fill: { color: '1E293B' },
    color: COLORS.textPrimary,
  };

  skuTableRows.push([
    { text: isTruncated ? 'All SKUs Total' : 'Total / Weighted Avg', options: totalStyle },
    { text: retailerLabel, options: { ...totalStyle, color: COLORS.textSecondary } },
    { text: '—', options: { ...totalStyle, align: 'right', color: COLORS.textMuted } },
    { text: '—', options: { ...totalStyle, align: 'right', color: COLORS.textMuted } },
    { text: '—', options: { ...totalStyle, align: 'right', color: COLORS.textMuted } },
    { text: '—', options: { ...totalStyle, align: 'right', color: COLORS.textMuted } },
    { text: formatInteger(summary.baselineUnits), options: { ...totalStyle, align: 'right' } },
    { text: formatInteger(summary.promoUnits), options: { ...totalStyle, align: 'right' } },
    {
      text: formatCurrency(summary.promoRevenue),
      options: { ...totalStyle, align: 'right', color: COLORS.sky },
    },
    {
      text: formatPercent(weightedMarginBeforeSpend),
      options: { ...totalStyle, align: 'right' },
    },
  ]);

  slide5.addTable(skuTableRows, {
    x: 0.55,
    y: 1.32,
    w: 8.9,
    colW: [2.25, 0.85, 0.65, 0.68, 0.6, 0.58, 0.78, 0.82, 0.9, 0.79],
    rowH: 0.34,
    fontFace: FONT,
    fontSize: 8.2,
    border: { type: 'solid', color: COLORS.border, pt: 0.5 },
    valign: 'middle',
    margin: [3, 4, 3, 4],
  });

  const filename = buildExportDeckFilename(retailerLabel, discountPct, tradeSpend);
  await pptx.writeFile({ fileName: filename });
  return filename;
}
