import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { SAMPLE_SKUS, type SKU } from '../src/data/skus.ts';
import { buildExecutiveDeck } from '../src/utils/exportDeck.ts';
import { CONSTRAINT_PRESETS, type SavedScenario } from '../src/utils/optimizer.ts';
import { calculateSkuRow, summarizePortfolio } from '../src/utils/promoMath.ts';
import { modes } from './helpers/themeColors.ts';

/** Builds the real .pptx in memory, the way the page does, and opens it */
async function openDeck(
  discountPct: number,
  tradeSpend: number,
  savedScenarios: SavedScenario[] = [],
  retailer?: string,
  skus: SKU[] = SAMPLE_SKUS
): Promise<JSZip> {
  const inView = skus.filter((sku) => !retailer || sku.retailer === retailer);
  const rows = inView.map((sku) => calculateSkuRow(sku, discountPct));
  const deck = buildExecutiveDeck({
    rows,
    filteredSkus: inView,
    summary: summarizePortfolio(rows, tradeSpend),
    selectedSku: inView[0],
    retailerLabel: retailer ?? 'All Retailers',
    discountPct,
    tradeSpend,
    constraints: CONSTRAINT_PRESETS[0].constraints,
    savedScenarios,
    customDataSource: null,
  });
  return JSZip.loadAsync((await deck.write({ outputType: 'nodebuffer' })) as Buffer);
}

/** The text on each slide */
async function slideTexts(...run: Parameters<typeof openDeck>): Promise<string[][]> {
  const zip = await openDeck(...run);
  const count = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length;
  return Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const xml = await zip.file(`ppt/slides/slide${i + 1}.xml`)!.async('string');
      return [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1].replaceAll('&amp;', '&'));
    })
  );
}

const saved = (over: Partial<SavedScenario>): SavedScenario => ({
  id: 'a', name: 'Run A', createdAt: '2026-12-20', mode: 'Uniform', retailerLabel: 'All Retailers',
  discountLabel: '15%', discountPctNumeric: 15, tradeSpend: 3000, skuCount: 6,
  incrementalUnits: 8010, promoRevenue: 128397.51, promoMarginPct: 47.65,
  netIncrementalProfit: 4076.71, roiPct: 135.89, totalRoiPct: 15.89, ...over,
});

test('the deck has seven numbered slides, including optimizer and scenario slides', async () => {
  const slides = await slideTexts(15, 3000);
  assert.equal(slides.length, 7);
  assert.ok(slides[5].includes('Multi-SKU Optimization: Uniform vs. Optimal Mix'));
  assert.ok(slides[6].includes('Scenario Benchmarks: Net Profit Comparison'));
  slides.slice(1).forEach((text, i) => assert.ok(text.includes(`${i + 2} / 7`)));
});

test('the cover names the active quick scenario, or Custom when none matches', async () => {
  assert.ok((await slideTexts(15, 3000))[0].includes('Balanced Promo'));
  assert.ok((await slideTexts(12, 3000))[0].includes('Custom'));
});

test('the optimizer slide shows ROI on total promo cost', async () => {
  const slide = (await slideTexts(15, 3000))[5];
  assert.ok(slide.includes('+17.6%'));
  assert.ok(!slide.includes('+141.7%'));
});

test('the optimizer slide never credits lower trade spend to better discounts', async () => {
  const text = (await slideTexts(15, 6500))[5].join('\n');
  assert.match(text, /\+\$169 from better discounts/);
  assert.doesNotMatch(text, /\+\$3,669/);
  assert.match(text, /saves \$3,500/);
});

test('the benchmark slide adds the current run only when it is not a quick scenario', async () => {
  const preset = (await slideTexts(15, 3000))[6];
  assert.ok(!preset.includes('Current Run (Custom)'));
  ['EDLP Baseline', 'Aggressive Q4', '-$3,316', 'Optimized Mix (Live)', '+$4,250'].forEach((t) =>
    assert.ok(preset.includes(t), t)
  );
  assert.ok((await slideTexts(12, 3000))[6].includes('Current Run (Custom)'));
});

test('saved scenarios add an eighth slide that names the best run', async () => {
  const slides = await slideTexts(15, 3000, [
    saved({}),
    saved({ id: 'b', name: 'Run B', netIncrementalProfit: 9000, totalRoiPct: undefined }),
  ]);
  assert.equal(slides.length, 8);
  assert.match(slides[7].join('\n'), /Run B \(\+\$9,000\)/);
  assert.ok(slides[7].includes('+15.9%'));
  assert.ok(slides[7].includes('N/A'));
  assert.ok(slides[1].includes('2 / 8'));
});

test('the benchmark chart leaves room between the lowest bar and the names under it', async () => {
  const zip = await openDeck(15, 3000);
  const charts = await Promise.all(zip.file(/^ppt\/charts\/chart\d+\.xml$/).map((f) => f.async('string')));
  const chart = charts.find((xml) => xml.includes('Net Incremental Profit'));
  assert.ok(chart);
  const axis = (tag: 'min' | 'max') => Number(chart.match(new RegExp(`<c:${tag} val="([^"]+)"`))?.[1]);
  const lowestBar = -9103;
  assert.ok(lowestBar - axis('min') >= (axis('max') - axis('min')) * 0.15, `axis starts at ${axis('min')}`);
});

/* ---- What was picked on the page ---- */

test('every slide names the discount, trade spend and retailer picked on the page', async () => {
  for (const [discountPct, tradeSpend, retailer, promo] of [
    [22, 5000, 'Walmart', ['22% off', '$5,000 trade spend', 'Walmart']],
    [35, 1500, undefined, ['35% off', '$1,500 trade spend', 'All Retailers']],
  ] as const) {
    const [cover, ...slides] = await slideTexts(discountPct, tradeSpend, [saved({})], retailer);
    for (const part of promo) assert.ok(cover.includes(part.replace(' trade spend', '')), `cover: ${part}`);
    slides.forEach((text, i) =>
      assert.ok(text.includes(`Your promo: ${promo.join('  ·  ')}`), `slide ${i + 2}`)
    );
  }
});

test('the deck only holds the retailer picked on the page', async () => {
  const zip = await openDeck(22, 5000, [], 'Walmart');
  const parts = Object.keys(zip.files).filter((f) => /^ppt\/(slides|charts)\/[a-z]+\d+\.xml$/.test(f));
  assert.ok(parts.length >= 10);
  for (const part of parts) {
    // The cover says where the sample data comes from, so it names all three
    const xml = (await zip.file(part)!.async('string')).replace(/Source: Synthetic[^<]*/, '');
    assert.doesNotMatch(xml, /Target|Kroger/, part);
  }
  // 7,526 units at $5.0622 plus 4,525 at $4.6722, worked out by hand
  assert.ok((await slideTexts(22, 5000, [], 'Walmart'))[2].includes('$59,240'));
});

test('the optimizer slide shows fewer SKUs when long names take two lines, so the table ends above the note', async () => {
  const named = (name: string) => Array.from({ length: 14 }, (_, i) => ({ ...SAMPLE_SKUS[0], id: `L-${i}`, name }));
  const shown = async (name: string) =>
    (await slideTexts(15, 3000, [], undefined, named(name)))[5].filter((text) => text === name).length;
  assert.equal(await shown('Honey Oat Granola 32oz'), 7);
  // Room for the rows is 2.05 inches. A two-line row is 0.36 inches high
  assert.equal(await shown('Family Size Organic Honey Oat Granola With Cranberries And Almonds 32oz'), 5);
});

test('all text is Arial, with titles in Arial Narrow bold', async () => {
  const zip = await openDeck(15, 3000, [saved({})]);
  const parts = Object.keys(zip.files).filter((f) => /^ppt\/(slides|charts|theme)\/[a-z]+\d+\.xml$/.test(f));
  const fonts = new Set<string>();
  for (const part of parts) {
    const xml = await zip.file(part)!.async('string');
    for (const [, font] of xml.matchAll(/<a:latin typeface="([^"]+)"/g)) fonts.add(font);
  }
  assert.deepEqual([...fonts].sort(), ['Arial', 'Arial Narrow']);

  const slides = await Promise.all(zip.file(/^ppt\/slides\/slide\d+\.xml$/).map((f) => f.async('string')));
  const runs = slides.flatMap((xml) => xml.split('<a:r>').slice(1));
  for (const run of runs) assert.match(run, /<a:latin typeface=/, 'no text falls back to another font');
  for (const title of ['Margin Simulator', 'Weekly Profit Bridge', 'Key Takeaways', 'SKU-Level Breakdown', 'Saved Scenarios Comparison (1)']) {
    assert.match(runs.find((run) => run.includes(`<a:t>${title}</a:t>`)) ?? '', /b="1".*typeface="Arial Narrow"/s, title);
  }
  assert.match(runs.find((run) => run.includes('Baseline Gross Profit')) ?? '', /typeface="Arial"/);
});

/* ---- Same look as the page ---- */

test('the deck only uses colors of the page in dark mode', async () => {
  const page = new Set(Object.values(modes.dark).map((hex) => hex.slice(1).toUpperCase()));
  // A loss, a margin under the limit and saved scenarios bring out the colors that are not always used
  const zip = await openDeck(35, 6500, [saved({}), saved({ id: 'b', netIncrementalProfit: 9000 })]);
  for (const part of Object.keys(zip.files).filter((f) => /^ppt\/(slides|charts)\/[a-z]+\d+\.xml$/.test(f))) {
    const xml = await zip.file(part)!.async('string');
    const other = [...xml.matchAll(/<a:srgbClr val="([^"]+)"/g)].map((m) => m[1].toUpperCase()).filter((hex) => !page.has(hex));
    assert.deepEqual([...new Set(other)], [], part);
  }
});

test('the scenario chart paints the promo being tested tag yellow, and only that one', async () => {
  for (const [discountPct, tradeSpend, name] of [[25, 6500, 'Aggressive Q4'], [22, 5000, 'Current']] as const) {
    const zip = await openDeck(discountPct, tradeSpend);
    const charts = await Promise.all(zip.file(/^ppt\/charts\/chart\d+\.xml$/).map((f) => f.async('string')));
    const chart = charts.find((xml) => xml.includes('Net Incremental Profit')) ?? assert.fail('chart');
    const names = [...chart.match(/<c:cat>.*?<\/c:cat>/s)![0].matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((m) => m[1]);
    const yellow = [...chart.matchAll(/<c:dPt>\s*<c:idx val="(\d+)"\/>.*?<a:srgbClr val="([^"]+)".*?<\/c:dPt>/gs)]
      .filter((m) => m[2].toLowerCase() === modes.dark.tag.slice(1))
      .map((m) => names[Number(m[1])]);
    assert.deepEqual(yellow, [name]);
  }
});
