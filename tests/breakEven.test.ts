import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SKUS, type SKU } from '../src/data/skus.ts';
import { getDiscountThresholds } from '../src/utils/promoMath.ts';

/** Weekly gross profit without unit rounding, worked out independently of the app. */
const profitAt = (sku: SKU, pct: number) =>
  sku.baselineWeeklyUnits *
  (1 + (pct / 100) * sku.liftMultiplier) *
  (sku.basePrice * (1 - pct / 100) - sku.unitCost);

test('at the break-even discount, promo profit equals no-promo profit', () => {
  for (const sku of SAMPLE_SKUS) {
    const { breakEvenDiscountPct } = getDiscountThresholds(sku);
    assert.ok(breakEvenDiscountPct !== null, sku.id);
    assert.ok(Math.abs(profitAt(sku, breakEvenDiscountPct) - profitAt(sku, 0)) < 0.01, sku.id);
    assert.ok(profitAt(sku, breakEvenDiscountPct + 1) < profitAt(sku, 0), sku.id);
  }
});

test('zero-margin discount is where promo price equals unit cost', () => {
  const sku = SAMPLE_SKUS[0];
  const { zeroMarginDiscountPct } = getDiscountThresholds(sku);
  assert.ok(Math.abs(sku.basePrice * (1 - zeroMarginDiscountPct / 100) - sku.unitCost) < 1e-9);
});

test('there is no break-even discount when any discount loses money', () => {
  const base = SAMPLE_SKUS[0];
  assert.equal(getDiscountThresholds({ ...base, liftMultiplier: 0 }).breakEvenDiscountPct, null);
  assert.equal(getDiscountThresholds({ ...base, liftMultiplier: 1 }).breakEvenDiscountPct, null);
  assert.equal(getDiscountThresholds({ ...base, unitCost: 9 }).breakEvenDiscountPct, null);
});
