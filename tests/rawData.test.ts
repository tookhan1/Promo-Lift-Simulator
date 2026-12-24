import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SAMPLE_SKUS, type SKU } from '../src/data/skus.ts';
import { decodeCsvFile, parseAndCleanSkuCsv } from '../src/utils/csvIngest.ts';
import { openReport, saveAsCsv } from './helpers/readWorkbook.ts';

const SAMPLE = { discountPct: 15, tradeSpend: 3000 };
const rawData = async (skus: SKU[], picks = SAMPLE) => (await openReport(skus, picks)).sheets['Raw data'];

test('raw data has every column and value of the CSV export it replaced', async () => {
  const old = readFileSync(new URL('./fixtures/old-csv-export-15pct-3000.csv', import.meta.url), 'utf8');
  const cells = (csv: string) => csv.replace('\uFEFF', '').trim().split(/\r?\n/).map((line) => line.split(','));
  const [oldHeaders, ...oldRows] = cells(old);
  const [headers, ...rows] = cells(saveAsCsv(await rawData(SAMPLE_SKUS)));
  assert.deepEqual(headers, oldHeaders);
  assert.equal(rows.length, oldRows.length);
  rows.forEach((row, r) =>
    row.forEach((cell, c) => {
      const before = oldRows[r][c];
      // The old file moved a cent between rows so the trade spend shares added up
      const same = cell === before || Math.abs(Number(cell) - Number(before)) < 0.011;
      assert.ok(same, `${headers[c]}, row ${r + 2}: ${cell} instead of ${before}`);
    })
  );
});

test('raw data saved as CSV loads back in without losing anything', async () => {
  const tricky: SKU[] = [
    { ...SAMPLE_SKUS[0], id: '012345678901', name: 'Chips, "Sea" Salt', retailer: 'HEB', baselineWeeklyUnits: 1234567 },
    { ...SAMPLE_SKUS[1], id: '012345678901', name: '+Protein Bar 12ct', retailer: 'Target' },
    { ...SAMPLE_SKUS[2], id: 'A-1', name: '=1+1', liftMultiplier: 0, promoDiscountPct: 12.5 },
    { ...SAMPLE_SKUS[3], name: 'Crème Brûlée 4pk', basePrice: 1299.95, liftMultiplier: 3.25 },
  ];
  for (const skus of [SAMPLE_SKUS, tricky]) {
    const report = parseAndCleanSkuCsv(saveAsCsv(await rawData(skus)));
    assert.deepEqual(report.skus, skus);
    assert.deepEqual([report.fatalErrors, report.rowWarnings, report.replacedRows, report.valueWarnings], [[], [], [], []]);
  }
});

test('12-digit product codes stay text, with their leading zero', async () => {
  const { A2 } = await rawData([{ ...SAMPLE_SKUS[0], id: '012345678901' }]);
  assert.equal(A2.value, '012345678901');
  assert.ok(A2.isText);
});

test('names that look like a formula are stored as text, so Excel does not run them', async () => {
  const { B2 } = await rawData([{ ...SAMPLE_SKUS[0], name: '=HYPERLINK("http://x")' }]);
  assert.deepEqual([B2.value, B2.isText, B2.formula], ['=HYPERLINK("http://x")', true, undefined]);
});

test('odd characters in a name cannot break the file', async () => {
  const { B2 } = await rawData([{ ...SAMPLE_SKUS[0], name: 'Mac & <Cheese>\u0007 "Big"' }]);
  assert.equal(B2.value, 'Mac & <Cheese> "Big"');
});

test('accents survive both CSV types Excel can save', () => {
  const plainCsv = new Uint8Array([0x43, 0x72, 0xe8, 0x6d, 0x65]); // "Crème" in CSV (Comma delimited)
  const utf8Csv = new Uint8Array([0xef, 0xbb, 0xbf, 0x43, 0x72, 0xc3, 0xa8, 0x6d, 0x65]); // in CSV UTF-8
  assert.equal(decodeCsvFile(plainCsv), 'Crème');
  assert.equal(decodeCsvFile(utf8Csv).replace('\uFEFF', ''), 'Crème');
});
