import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { SAMPLE_SKUS, type SKU } from '../src/data/skus.ts';
import { buildReportWorkbook } from '../src/utils/exportWorkbook.ts';
import { CONSTRAINT_PRESETS, type SavedScenario } from '../src/utils/optimizer.ts';
import { calculateSkuRow, summarizePortfolio } from '../src/utils/promoMath.ts';

interface ReadCell { value: string; formula?: string; isText: boolean }
type ReadSheet = Record<string, ReadCell>;

/** Opens the real .xlsx and returns its cells by sheet name and address */
async function open(skus: SKU[], discountPct: number, tradeSpend: number, savedScenarios: SavedScenario[] = []) {
  const rows = skus.map((s) => calculateSkuRow(s, discountPct));
  const summary = summarizePortfolio(rows, tradeSpend);
  const zip = await JSZip.loadAsync(
    await buildReportWorkbook({
      rows, filteredSkus: skus, summary, retailerLabel: 'All Retailers', discountPct, tradeSpend,
      constraints: CONSTRAINT_PRESETS[0].constraints, savedScenarios, customDataSource: null,
    })
  );
  const text = (path: string) => zip.file(path)!.async('string');
  const plain = (xml: string) =>
    xml.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  const names = [...(await text('xl/workbook.xml')).matchAll(/<sheet name="([^"]+)"/g)].map((m) => plain(m[1]));
  const sheets: Record<string, ReadSheet> = {};
  for (const [i, name] of names.entries()) {
    const xml = await text(`xl/worksheets/sheet${i + 1}.xml`);
    sheets[name] = Object.fromEntries(
      [...xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)>(?:<f>([^<]*)<\/f>)?(?:<v>([^<]*)<\/v>|<is><t[^>]*>([^<]*)<\/t><\/is>)?<\/c>/g)].map(
        ([, ref, attrs, formula, v, t]) => [
          ref,
          { value: plain(v ?? t ?? ''), formula: formula && plain(formula), isText: /t="(inlineStr|str)"/.test(attrs) },
        ]
      )
    );
  }
  return { names, sheets, summary, rows };
}

const column = (sheet: ReadSheet, header: string) => {
  const ref = Object.keys(sheet).find((r) => /^[A-Z]+1$/.test(r) && sheet[r].value === header);
  assert.ok(ref, `column ${header}`);
  return ref.replace(/\d+/, '');
};

test('the report has one tab per topic', async () => {
  const { names } = await open(SAMPLE_SKUS, 15, 3000);
  assert.deepEqual(names, ['Summary', 'SKU detail', 'Retailers', 'Discount curve', 'Optimizer', 'Scenarios', 'Notes']);
});

test('12-digit product codes stay text, with their leading zero', async () => {
  const { sheets } = await open([{ ...SAMPLE_SKUS[0], id: '012345678901' }], 15, 3000);
  assert.deepEqual(sheets['SKU detail'].A2, { value: '012345678901', formula: undefined, isText: true });
});

test('the summary shows the same results as the app, and calculates them with formulas', async () => {
  const { sheets, summary } = await open(SAMPLE_SKUS, 15, 3000);
  const cells = Object.entries(sheets.Summary);
  const valueNextTo = (label: string, col: string) => {
    const [ref] = cells.find(([r, c]) => r.startsWith('A') && c.value === label) ?? assert.fail(label);
    return sheets.Summary[ref.replace('A', col)];
  };
  for (const [label, col, expected] of [
    ['Units sold', 'C', summary.promoUnits],
    ['Gross revenue', 'C', summary.promoRevenue],
    ['Gross profit after trade spend', 'D', summary.netIncrementalProfit],
    ['Net incremental profit', 'B', summary.netIncrementalProfit],
    ['Total promo cost', 'B', summary.totalPromoInvestment],
    ['ROI on total promo cost', 'B', summary.totalRoiPct! / 100],
  ] as const) {
    const cell = valueNextTo(label, col);
    assert.ok(cell.formula, `${label} is a formula`);
    assert.ok(Math.abs(Number(cell.value) - expected) < 1e-6, `${label}: ${cell.value} vs ${expected}`);
  }
  assert.equal(valueNextTo('Discount', 'B').value, '0.15');
  assert.equal(sheets.Summary.A2.value, '15% off earns $4,081 more a week than no promo');
});

test('SKU detail and retailers add up to the summary', async () => {
  const { sheets, summary, rows } = await open(SAMPLE_SKUS, 15, 3000);
  for (const [name, count] of [['SKU detail', rows.length], ['Retailers', 3]] as const) {
    const col = column(sheets[name], 'Net incremental profit');
    let total = 0;
    for (let r = 2; r <= count + 1; r += 1) {
      assert.ok(sheets[name][`${col}${r}`].formula);
      total += Number(sheets[name][`${col}${r}`].value);
    }
    assert.ok(Math.abs(total - summary.netIncrementalProfit) < 1e-6, name);
    assert.equal(sheets[name][`${col}${count + 2}`], undefined, 'no total row to double count');
  }
});

test('formulas only use columns that exist', async () => {
  const { sheets } = await open(SAMPLE_SKUS, 15, 3000);
  const tabs: Record<string, string> = { SkuDetail: 'SKU detail', Retailers: 'Retailers', DiscountCurve: 'Discount curve' };
  const formulas = Object.values(sheets).flatMap((s) => Object.values(s).flatMap((c) => c.formula ?? []));
  assert.ok(formulas.length > 300);
  for (const formula of formulas) {
    for (const [, table, name] of formula.matchAll(/(\w+)\[(?:\[#This Row\],\[)?([^\[\]]+)\]/g)) {
      column(sheets[tabs[table]], name);
    }
  }
});

test('the discount curve holds every discount from 0% to 40%', async () => {
  const { sheets, summary } = await open(SAMPLE_SKUS, 15, 3000);
  const net = column(sheets['Discount curve'], 'Net incremental profit');
  assert.equal(sheets['Discount curve'].A2.value, '0');
  assert.equal(sheets['Discount curve'].A42.value, '0.4');
  assert.ok(Math.abs(Number(sheets['Discount curve'][`${net}17`].value) - summary.netIncrementalProfit) < 1e-6);
});

test('scenarios list the quick ones, the best mix and the saved ones', async () => {
  const saved = { id: 'a', name: 'Holiday & "Display"', createdAt: '2026-12-20', mode: 'Uniform',
    retailerLabel: 'All Retailers', discountLabel: '20%', discountPctNumeric: 20, tradeSpend: 5000, skuCount: 6,
    incrementalUnits: 1, promoRevenue: 2, promoMarginPct: 40, netIncrementalProfit: 4, roiPct: 5 } as SavedScenario;
  const { sheets } = await open(SAMPLE_SKUS, 15, 3000, [saved]);
  const labels = Object.entries(sheets.Scenarios).filter(([r]) => /^A\d+$/.test(r)).map(([, c]) => c.value);
  assert.deepEqual(labels, ['Scenario', 'EDLP Baseline', 'Balanced Promo', 'Aggressive Q4', 'Deep Discount Clearance', 'Optimized Mix', 'Holiday & "Display"']);
});

test('odd characters in a name cannot break the file', async () => {
  const { sheets } = await open([{ ...SAMPLE_SKUS[0], name: 'Mac & <Cheese>\u0007 "Big"' }], 0, 0);
  assert.equal(sheets['SKU detail'].B2.value, 'Mac & <Cheese> "Big"');
});
