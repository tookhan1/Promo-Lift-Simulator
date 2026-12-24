import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SKUS } from '../src/data/skus.ts';
import { runMultiSkuOptimization } from '../src/utils/optimizer.ts';

test('the profit gain splits into better discounts and lower trade spend', () => {
  const limits = { marginFloorPct: 45, maxDiscountPct: 30, budgetCap: 3000 };
  const sameSpend = runMultiSkuOptimization(SAMPLE_SKUS, 15, 3000, limits);
  const overBudget = runMultiSkuOptimization(SAMPLE_SKUS, 15, 6500, limits);
  assert.equal(sameSpend.spendSaved, 0);
  assert.equal(overBudget.spendSaved, 3500);
  assert.equal(overBudget.discountGain.toFixed(2), '169.38');
  assert.equal(sameSpend.discountGain.toFixed(2), overBudget.discountGain.toFixed(2));
  assert.ok(Math.abs(overBudget.discountGain + overBudget.spendSaved - overBudget.netProfitGain) < 1e-6);
});
