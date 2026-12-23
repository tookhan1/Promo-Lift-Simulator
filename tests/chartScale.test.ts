import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getNiceTicks } from '../src/utils/chartScale.ts';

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
