import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SKUS } from '../src/data/skus.ts';
import {
  buildNetProfitCurve,
  buildVerdict,
  calculateSkuRow,
  findProfitableRange,
  summarizePortfolio,
} from '../src/utils/promoMath.ts';

const summaryAt = (discountPct: number, tradeSpend: number) =>
  summarizePortfolio(SAMPLE_SKUS.map((s) => calculateSkuRow(s, discountPct)), tradeSpend);

test('the profit curve matches the KPI figures at every discount', () => {
  const curve = buildNetProfitCurve(SAMPLE_SKUS, 3000);
  assert.equal(curve.length, 41);
  for (const point of curve) {
    assert.equal(
      point.netIncrementalProfit,
      summaryAt(point.discountPct, 3000).netIncrementalProfit
    );
  }
});

test('the profitable range and best discount agree with the curve', () => {
  const curve = buildNetProfitCurve(SAMPLE_SKUS, 3000);
  const range = findProfitableRange(curve);
  assert.ok(range);
  const net = (d: number) => summaryAt(d, 3000).netIncrementalProfit;
  assert.ok(net(range.fromPct) > 0 && net(range.fromPct - 1) <= 0);
  assert.ok(net(range.toPct) > 0 && net(range.toPct + 1) <= 0);
  assert.equal(net(range.best.discountPct), Math.max(...curve.map((p) => p.netIncrementalProfit)));
});

test('there is no profitable range when trade spend can never be earned back', () => {
  assert.equal(findProfitableRange(buildNetProfitCurve(SAMPLE_SKUS, 15000)), null);
});

test('the verdict says in words what the numbers say', () => {
  assert.equal(buildVerdict(summaryAt(15, 3000), 15), '15% off earns $4,081 more a week than no promo');
  assert.equal(buildVerdict(summaryAt(35, 1500), 35), '35% off earns $9,103 less a week than no promo');
  assert.equal(buildVerdict(summaryAt(0, 3000), 0), '0% off earns $3,000 less a week than no promo');
  assert.equal(buildVerdict(summaryAt(0, 0), 0), 'No promo is running. Raise the discount to test one.');
});
