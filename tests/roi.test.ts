import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SKUS } from '../src/data/skus.ts';
import { buildScenariosCsv } from '../src/utils/exportCsv.ts';
import { type SavedScenario } from '../src/utils/optimizer.ts';
import { calculateSkuRow, summarizePortfolio } from '../src/utils/promoMath.ts';

const summaryAt = (discountPct: number, tradeSpend: number) =>
  summarizePortfolio(SAMPLE_SKUS.map((s) => calculateSkuRow(s, discountPct)), tradeSpend);

test('promo units round the way Excel does', () => {
  // 1250 × (1 + 15% × 3.8) is exactly 1962.5, but computers store it a hair below
  assert.equal(calculateSkuRow(SAMPLE_SKUS[5], 15).promoUnits, 1963);
  const sku = { ...SAMPLE_SKUS[5], baselineWeeklyUnits: 5730, liftMultiplier: 2.5 };
  assert.equal(calculateSkuRow(sku, 6).promoUnits, 6590);
});

test('sample data at 15% and $3,000 gives the figures Excel calculates', () => {
  const s = summaryAt(15, 3000);
  assert.equal(s.netIncrementalProfit.toFixed(2), '4080.76');
  assert.equal(s.markdownCost.toFixed(2), '22659.88');
  assert.equal(s.totalPromoInvestment.toFixed(2), '25659.88');
  assert.equal(s.totalRoiPct?.toFixed(2), '15.90');
  assert.equal(s.roiPct?.toFixed(2), '136.03');
});

test('a discount with no fixed spend still has a total ROI', () => {
  const s = summaryAt(15, 0);
  assert.equal(s.roiPct, null);
  assert.ok(s.totalRoiPct !== null && s.totalRoiPct > 0);
});

test('no discount and no spend gives no ROI instead of dividing by zero', () => {
  assert.equal(summaryAt(0, 0).totalRoiPct, null);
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
