import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatAxisDollars, getNiceTicks } from '../src/utils/chartScale.ts';

test('axis ticks are round, evenly spaced, include zero and cover the data', () => {
  for (const [min, max] of [[-18582, 4087], [0, 55925], [-3000, 0], [0, 0], [-0.4, 58]]) {
    const ticks = getNiceTicks(min, max, 5);
    const step = ticks[1] - ticks[0];
    assert.ok(ticks[0] <= min && ticks[ticks.length - 1] >= max, `${min}..${max}`);
    assert.ok(ticks.includes(0));
    assert.ok(ticks.length >= 2 && ticks.length <= 8);
    ticks.slice(1).forEach((t, i) => assert.ok(Math.abs(t - ticks[i] - step) < 1e-9));
    assert.match(String(Number((step / 10 ** Math.floor(Math.log10(step))).toFixed(6))), /^(1|2|2\.5|5)$/);
  }
});

test('axis labels stay short enough to keep their minus sign', () => {
  assert.deepEqual([-20000, 0, 5000].map((v) => formatAxisDollars(v, 20000)), ['-$20,000', '$0', '+$5,000']);
  assert.deepEqual([-800000, 0, 200000].map((v) => formatAxisDollars(v, 800000)), ['-$800K', '$0', '+$200K']);
  assert.equal(formatAxisDollars(-1500000, 2000000), '-$1.5M');
  assert.equal(formatAxisDollars(50000, 200000), '+$50K');
});
