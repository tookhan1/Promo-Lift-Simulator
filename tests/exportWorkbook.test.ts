import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SKUS } from '../src/data/skus.ts';
import { type SavedScenario } from '../src/utils/optimizer.ts';
import { column, columnValues, nextTo, openReport } from './helpers/readWorkbook.ts';

const SAMPLE = { discountPct: 15, tradeSpend: 3000 };

test('the report has one visible tab per topic', async () => {
  const { tabs } = await openReport(SAMPLE_SKUS, SAMPLE);
  assert.deepEqual(tabs.map((t) => t.name), ['Summary', 'Raw data', 'Retailers', 'Discount curve', 'Optimizer', 'Scenarios', 'Notes']);
  assert.ok(tabs.every((t) => !t.isHidden));
});

test('the summary shows the same results as the app, and calculates them with formulas', async () => {
  const { sheets, summary } = await openReport(SAMPLE_SKUS, SAMPLE);
  for (const [label, col, expected] of [
    ['Units sold', 'C', summary.promoUnits],
    ['Gross revenue', 'C', summary.promoRevenue],
    ['Gross profit after trade spend', 'D', summary.netIncrementalProfit],
    ['Net incremental profit', 'B', summary.netIncrementalProfit],
    ['Total promo cost', 'B', summary.totalPromoInvestment],
    ['ROI on total promo cost', 'B', summary.totalRoiPct! / 100],
  ] as const) {
    const cell = nextTo(sheets.Summary, label, col);
    assert.ok(cell.formula, `${label} is a formula`);
    assert.ok(Math.abs(Number(cell.value) - expected) < 1e-6, `${label}: ${cell.value} vs ${expected}`);
  }
  assert.equal(nextTo(sheets.Summary, 'Discount').value, '0.15');
  assert.equal(sheets.Summary.A2.value, '15% off earns $4,081 more a week than no promo');
});

test('raw data and retailers add up to the summary', async () => {
  const { sheets, summary, rows } = await openReport(SAMPLE_SKUS, SAMPLE);
  for (const [name, header, count] of [
    ['Raw data', 'Net Incremental Profit', rows.length],
    ['Retailers', 'Net incremental profit', 3],
  ] as const) {
    const values = columnValues(sheets[name], header);
    assert.equal(values.length, count, 'no total row to double count');
    const total = values.reduce((sum, v) => sum + Number(v), 0);
    assert.ok(Math.abs(total - summary.netIncrementalProfit) < 1e-6, name);
    assert.ok(sheets[name][`${column(sheets[name], header)}2`].formula);
  }
});

test('the other tabs calculate from the raw data tab, using columns that exist', async () => {
  const { sheets } = await openReport(SAMPLE_SKUS, SAMPLE);
  const tabs: Record<string, string> = { RawData: 'Raw data', Retailers: 'Retailers', DiscountCurve: 'Discount curve' };
  const readsRawData = new Set<string>();
  for (const [name, sheet] of Object.entries(sheets)) {
    for (const { formula } of Object.values(sheet)) {
      for (const [, table, header] of (formula ?? '').matchAll(/(\w+)\[(?:\[#This Row\],\[)?([^\[\]]+)\]/g)) {
        assert.ok(tabs[table], `table ${table}`);
        column(sheets[tabs[table]], header);
        if (table === 'RawData') readsRawData.add(name);
      }
    }
  }
  assert.deepEqual([...readsRawData], ['Summary', 'Raw data', 'Retailers', 'Discount curve']);
});

test('the discount curve holds every discount from 0% to 40%', async () => {
  const { sheets, summary } = await openReport(SAMPLE_SKUS, SAMPLE);
  const net = column(sheets['Discount curve'], 'Net incremental profit');
  assert.equal(sheets['Discount curve'].A2.value, '0');
  assert.equal(sheets['Discount curve'].A42.value, '0.4');
  assert.ok(Math.abs(Number(sheets['Discount curve'][`${net}17`].value) - summary.netIncrementalProfit) < 1e-6);
});

const savedRun = { id: 'a', name: 'Holiday & "Display"', createdAt: '2026-12-20', mode: 'Uniform',
  retailerLabel: 'All Retailers', discountLabel: '20%', discountPctNumeric: 20, tradeSpend: 5000, skuCount: 6,
  incrementalUnits: 1, promoRevenue: 2, promoMarginPct: 40, netIncrementalProfit: 4, roiPct: 150, totalRoiPct: 25 } as SavedScenario;

test('scenarios list the quick ones, the best mix and the saved ones', async () => {
  const { sheets } = await openReport(SAMPLE_SKUS, { ...SAMPLE, savedScenarios: [savedRun] });
  assert.deepEqual(columnValues(sheets.Scenarios, 'Scenario'),
    ['EDLP Baseline', 'Balanced Promo', 'Aggressive Q4', 'Deep Discount Clearance', 'Optimized Mix', 'Holiday & "Display"']);
});

test('the scenarios tab holds everything the old scenario CSV had', async () => {
  const { sheets } = await openReport(SAMPLE_SKUS, { ...SAMPLE, savedScenarios: [savedRun] });
  const last = (header: string) => columnValues(sheets.Scenarios, header).at(-1);
  assert.deepEqual(
    ['Type', 'Saved on', 'Retailer view', 'Discount', 'Trade spend', 'SKUs', 'Extra units', 'Promo revenue',
      'Margin after trade spend', 'Net incremental profit', 'ROI on total promo cost', 'ROI on trade spend only'].map(last),
    ['Saved', '2026-12-20', 'All Retailers', '0.2', '5000', '6', '1', '2', '0.4', '4', '0.25', '1.5']);
});

test('scenarios saved before total ROI existed show N/A', async () => {
  const { totalRoiPct: _, ...old } = savedRun;
  const { sheets } = await openReport(SAMPLE_SKUS, { ...SAMPLE, savedScenarios: [old] });
  assert.equal(columnValues(sheets.Scenarios, 'ROI on total promo cost').at(-1), 'N/A');
});

test('the scenarios tab points out the current run, also when it is a quick scenario', async () => {
  for (const [discountPct, tradeSpend, name] of [[25, 6500, 'Aggressive Q4'], [22, 5000, 'Current run']] as const) {
    const { sheets } = await openReport(SAMPLE_SKUS, { discountPct, tradeSpend });
    const names = columnValues(sheets.Scenarios, 'Scenario');
    const current = columnValues(sheets.Scenarios, 'Type').flatMap((type, i) => (/current run/i.test(type) ? names[i] : []));
    assert.deepEqual(current, [name]);
  }
});

/* ---- Charts ---- */

/** Every range a chart draws, with the numbers stored in the chart file */
async function readCharts(report: Awaited<ReturnType<typeof openReport>>) {
  const files = Object.keys(report.zip.files).filter((f) => /^xl\/charts\/chart\d+\.xml$/.test(f)).sort();
  return Promise.all(
    files.map(async (file) => {
      const xml = await report.text(file);
      return {
        title: xml.match(/<c:title>.*?<a:t>([^<]*)</)?.[1],
        series: xml.split('<c:ser>').slice(1).map((ser) =>
          Object.fromEntries(
            [...ser.matchAll(/<c:(tx|cat|val|xVal|yVal)>.*?<c:f>([^<]*)<\/c:f>(.*?)<\/c:\1>/g)].map(([, part, ref, cache]) => [
              part,
              { ref: ref.replaceAll('&apos;', "'"), stored: [...cache.matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((m) => m[1]) },
            ])
          )
        ),
      };
    })
  );
}

test('the summary has a profit by discount chart and a revenue by retailer chart', async () => {
  const report = await openReport(SAMPLE_SKUS, SAMPLE);
  const charts = await readCharts(report);
  assert.deepEqual(charts.map((c) => c.title), ['Weekly profit by discount', 'Weekly revenue by retailer']);
  assert.match(await report.text('xl/worksheets/sheet1.xml'), /<drawing r:id="rId1"\/>/);

  const [profit, revenue] = charts;
  assert.equal(profit.series[0].xVal.stored.length, 41);
  assert.deepEqual(profit.series[1].xVal.stored, ['0.15']);
  assert.equal(Math.round(Number(profit.series[1].yVal.stored[0])), 4081);
  assert.deepEqual(profit.series[1].tx.stored, ['15% off']);
  assert.deepEqual(revenue.series.map((s) => s.tx.stored[0]), ['No promo', '15% off']);
  assert.deepEqual(revenue.series[1].cat.stored, ['Walmart', 'Target', 'Kroger']);
  assert.deepEqual(revenue.series[1].val.stored.map((v) => Math.round(Number(v))), [55925, 39237, 33244]);
});

test('charts draw live cells, so they move when the discount is changed in Excel', async () => {
  const report = await openReport(SAMPLE_SKUS, { discountPct: 22, tradeSpend: 5000, retailer: 'Target' });
  let checked = 0;
  for (const { series } of await readCharts(report)) {
    for (const { ref, stored } of series.flatMap((s) => Object.values(s))) {
      const [, sheet, col, from, , to = from] = ref.match(/^'?([^'!]+)'?!\$([A-Z]+)\$(\d+)(:\$[A-Z]+\$(\d+))?$/) ?? assert.fail(ref);
      const cells = Array.from({ length: Number(to) - Number(from) + 1 }, (_, i) => report.sheets[sheet][`${col}${Number(from) + i}`]);
      assert.deepEqual(stored, cells.map((c) => c.value), ref);
      checked += 1;
    }
  }
  assert.equal(checked, 12);
});

/* ---- What was picked on the page ---- */

test('the report uses the discount, trade spend and retailer picked on the page', async () => {
  // Net profit worked out by hand from the price, cost, units and elasticity of each SKU
  for (const [retailer, discountPct, tradeSpend, skuIds, verdict] of [
    ['Walmart', 22, 5000, ['SKU-101', 'SKU-102'], '22% off earns $3,508 less a week than no promo'],
    ['Kroger', 10, 0, ['SKU-301', 'SKU-302'], '10% off earns $1,542 more a week than no promo'],
  ] as const) {
    const { sheets } = await openReport(SAMPLE_SKUS, { discountPct, tradeSpend, retailer });
    const s = sheets.Summary;
    assert.equal(s.A2.value, verdict);
    assert.equal(nextTo(s, 'Discount').value, String(discountPct / 100));
    assert.equal(nextTo(s, 'Trade spend').value, String(tradeSpend));
    assert.equal(nextTo(s, 'Retailer view').value, retailer);
    assert.equal(nextTo(s, 'Weekly result', 'C').value, `${discountPct}% off`, 'result column names the discount');

    assert.deepEqual(columnValues(sheets['Raw data'], 'SKU ID'), skuIds);
    assert.deepEqual(new Set(columnValues(sheets['Raw data'], 'Promo Discount Pct')), new Set([String(discountPct)]));
    const shares = columnValues(sheets['Raw data'], 'Trade Spend Share').reduce((sum, v) => sum + Number(v), 0);
    assert.ok(Math.abs(shares - tradeSpend) < 1e-6);
    assert.deepEqual(columnValues(sheets.Retailers, 'Retailer'), [retailer]);
    assert.deepEqual(columnValues(sheets.Optimizer, 'SKU ID'), skuIds);
    assert.deepEqual(new Set(columnValues(sheets.Scenarios, 'Retailer view')), new Set([retailer]));
  }
});

test('the discount curve highlights the row of the chosen discount', async () => {
  const report = await openReport(SAMPLE_SKUS, { discountPct: 22, tradeSpend: 5000 });
  const sheet = await report.text(`xl/worksheets/sheet${report.names.indexOf('Discount curve') + 1}.xml`);
  const [, range, style, rule] = sheet.match(/<conditionalFormatting sqref="([^"]+)"><cfRule type="expression" dxfId="(\d+)"[^>]*><formula>([^<]*Promo_Discount[^<]*)</) ?? assert.fail('no highlight');
  assert.equal(range, 'A2:F42');
  assert.equal(rule, 'ROUND($A2-Promo_Discount,4)=0');
  const looks = (await report.text('xl/styles.xml')).split('<dxfs')[1].match(/<dxf>.*?<\/dxf>/g)!;
  assert.match(looks[Number(style)], /<fill>/);
});
