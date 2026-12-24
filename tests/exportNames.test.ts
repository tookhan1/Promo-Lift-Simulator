import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildExportDeckFilename } from '../src/utils/exportDeck.ts';
import { buildExportWorkbookFilename } from '../src/utils/exportWorkbook.ts';
import { buildExportCsvFilename } from '../src/utils/exportCsv.ts';

const date = new Date(2026, 11, 5);

test('exports use short, dated file names', () => {
  assert.equal(buildExportCsvFilename(date), 'CPG Promo Simulator 2026-12-05.csv');
  assert.equal(buildExportWorkbookFilename(date), 'CPG Promo Simulator 2026-12-05.xlsx');
  assert.equal(buildExportDeckFilename(date), 'CPG Promo Simulator Deck 2026-12-05.pptx');
});
