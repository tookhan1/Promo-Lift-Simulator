import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildExportDeckFilename } from '../src/utils/exportDeck.ts';
import { buildExportCsvFilename } from '../src/utils/promoMath.ts';

const date = new Date(2026, 11, 5);

test('exports use short, dated file names', () => {
  assert.equal(buildExportCsvFilename(date), 'CPG Promo Simulator 2026-12-05.csv');
  assert.equal(buildExportDeckFilename(date), 'CPG Promo Simulator Deck 2026-12-05.pptx');
});
