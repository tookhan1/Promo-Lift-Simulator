import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SKUS, type SKU } from '../src/data/skus.ts';
import { parseAndCleanSkuCsv } from '../src/utils/csvIngest.ts';
import { buildScenariosCsv, buildSimulationCsv } from '../src/utils/exportCsv.ts';
import { type SavedScenario } from '../src/utils/optimizer.ts';
import { calculateSkuRow, summarizePortfolio } from '../src/utils/promoMath.ts';

const rowsAt = (skus: SKU[], discountPct: number) => skus.map((s) => calculateSkuRow(s, discountPct));

/** Header names mapped to each row's values. Only for files without quoted commas */
function table(csv: string): Array<Record<string, string>> {
  const [head, ...lines] = csv.replace('\uFEFF', '').split('\r\n').map((l) => l.split(','));
  return lines.map((cells) => {
    assert.equal(cells.length, head.length);
    return Object.fromEntries(head.map((name, i) => [name, cells[i]]));
  });
}
const sum = (rows: Array<Record<string, string>>, column: string) =>
  Number(rows.reduce((total, row) => total + Number(row[column]), 0).toFixed(2));

test('the CSV is one table: a header, then one row per SKU and nothing else', () => {
  const csv = buildSimulationCsv(rowsAt(SAMPLE_SKUS, 15), 3000);
  assert.ok(csv.startsWith('\uFEFFSKU ID,SKU Name,'));
  assert.deepEqual(table(csv).map((r) => r['SKU ID']), SAMPLE_SKUS.map((s) => s.id));
});

test('adding up the columns gives the totals on screen, to the cent', () => {
  for (const [discountPct, tradeSpend] of [[15, 3000], [28, 1000], [0, 250], [33, 0]]) {
    const rows = rowsAt(SAMPLE_SKUS, discountPct);
    const s = summarizePortfolio(rows, tradeSpend);
    const t = table(buildSimulationCsv(rows, tradeSpend));
    assert.equal(sum(t, 'Trade Spend Share'), tradeSpend);
    assert.equal(sum(t, 'Promo Units'), s.promoUnits);
    assert.ok(Math.abs(sum(t, 'Promo Revenue') - s.promoRevenue) < 0.03);
    assert.ok(Math.abs(sum(t, 'Price Discount Cost') - s.markdownCost) < 0.03);
    assert.ok(Math.abs(sum(t, 'Net Incremental Profit') - s.netIncrementalProfit) < 0.03);
  }
});

test('each row can be recalculated from its own numbers', () => {
  for (const r of table(buildSimulationCsv(rowsAt(SAMPLE_SKUS, 15), 3000))) {
    const n = (column: string) => Number(r[column]);
    const same = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0051, `${r['SKU ID']}: ${a} vs ${b}`);
    same(n('Promo Units') * n('Promo Price'), n('Promo Revenue'));
    same(n('Promo Revenue') - n('Baseline Revenue'), n('Incremental Revenue'));
    same(n('Promo Gross Profit') - n('Baseline Gross Profit'), n('Incremental Gross Profit'));
    same(n('Incremental Gross Profit') - n('Trade Spend Share'), n('Net Incremental Profit'));
  }
});

test('an exported file loads back in without losing anything', () => {
  const tricky: SKU[] = [
    { ...SAMPLE_SKUS[0], id: '012345678901', name: 'Chips, "Sea" Salt', retailer: 'HEB' },
    { ...SAMPLE_SKUS[1], id: '012345678901', name: '+Protein Bar 12ct', retailer: 'Target' },
    { ...SAMPLE_SKUS[2], id: 'A-1', name: '=1+1', liftMultiplier: 0, promoDiscountPct: 12.5 },
  ];
  for (const skus of [SAMPLE_SKUS, tricky]) {
    const report = parseAndCleanSkuCsv(buildSimulationCsv(rowsAt(skus, 15), 3000));
    assert.deepEqual(report.skus, skus);
    assert.deepEqual([report.fatalErrors, report.rowWarnings, report.replacedRows, report.valueWarnings], [[], [], [], []]);
  }
});

test('text that looks like a formula cannot run in Excel', () => {
  const rows = rowsAt([{ ...SAMPLE_SKUS[0], name: '=HYPERLINK("http://x")' }], 40);
  assert.match(buildSimulationCsv(rows, 0), /"'=HYPERLINK\(""http:\/\/x""\)"/);
  const scenario = { name: '@cmd', mode: 'Uniform', createdAt: '', retailerLabel: '', discountLabel: '',
    tradeSpend: 0, skuCount: 1, incrementalUnits: 0, promoRevenue: 0, promoMarginPct: 0,
    netIncrementalProfit: -5, roiPct: null } as unknown as SavedScenario;
  const line = buildScenariosCsv([scenario]).split('\r\n')[1];
  assert.ok(line.startsWith("'@cmd,"));
  assert.ok(line.includes(',-5.00,'), 'negative numbers stay numbers');
});
