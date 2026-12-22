import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SKUS } from '../src/data/skus.ts';
import { buildScenariosCsv, type SavedScenario } from '../src/utils/optimizer.ts';
import { buildSimulationCsv, calculateSkuRow, summarizePortfolio } from '../src/utils/promoMath.ts';

const summaryAt = (discountPct: number, tradeSpend: number) =>
  summarizePortfolio(SAMPLE_SKUS.map((s) => calculateSkuRow(s, discountPct)), tradeSpend);

test('sample data at 15% and $3,000 gives the hand-checked ROI figures', () => {
  const s = summaryAt(15, 3000);
  assert.equal(s.netIncrementalProfit.toFixed(2), '4076.71');
  assert.equal(s.markdownCost.toFixed(2), '22658.39');
  assert.equal(s.totalPromoInvestment.toFixed(2), '25658.39');
  assert.equal(s.totalRoiPct?.toFixed(2), '15.89');
  assert.equal(s.roiPct?.toFixed(2), '135.89');
});

test('a discount with no fixed spend still has a total ROI', () => {
  const s = summaryAt(15, 0);
  assert.equal(s.roiPct, null);
  assert.ok(s.totalRoiPct !== null && s.totalRoiPct > 0);
});

test('no discount and no spend gives no ROI instead of dividing by zero', () => {
  assert.equal(summaryAt(0, 0).totalRoiPct, null);
});

test('simulation CSV reports both ROI figures and the promo cost', () => {
  const rows = SAMPLE_SKUS.map((s) => calculateSkuRow(s, 15));
  const csv = buildSimulationCsv({
    rows,
    summary: summarizePortfolio(rows, 3000),
    retailerLabel: 'All Retailers',
    discountPct: 15,
    tradeSpend: 3000,
  });
  assert.match(csv, /^Markdown Cost,22658\.39,/m);
  assert.match(csv, /^Total Promo Cost,25658\.39,/m);
  assert.match(csv, /^ROI on Total Promo Cost %,15\.89,/m);
  assert.match(csv, /^ROI on Fixed Spend Only %,135\.89,/m);
});

test('scenarios saved before total ROI existed export as N/A', () => {
  const old = {
    id: 'sc-1', name: 'Old run', createdAt: '2026-12-20', mode: 'Uniform',
    retailerLabel: 'All Retailers', discountLabel: '15%', discountPctNumeric: 15,
    tradeSpend: 3000, skuCount: 6, incrementalUnits: 8010, promoRevenue: 128397.51,
    promoMarginPct: 47.65, netIncrementalProfit: 4076.71, roiPct: 135.89,
  } as SavedScenario;
  const [header, row] = buildScenariosCsv([old, { ...old, totalRoiPct: 15.89 }]).split('\r\n');
  assert.ok(header.endsWith('ROI on Total Promo Cost %,ROI on Fixed Spend Only %'));
  assert.ok(row.endsWith('N/A,135.89'));
});
