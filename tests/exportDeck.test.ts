import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { SAMPLE_SKUS } from '../src/data/skus.ts';
import { buildExecutiveDeck } from '../src/utils/exportDeck.ts';
import { CONSTRAINT_PRESETS, type SavedScenario } from '../src/utils/optimizer.ts';
import { calculateSkuRow, groupByRetailer, summarizePortfolio } from '../src/utils/promoMath.ts';

/** Builds the real .pptx in memory and returns the text on each slide */
async function slideTexts(
  discountPct: number,
  tradeSpend: number,
  savedScenarios: SavedScenario[] = []
): Promise<string[][]> {
  const rows = SAMPLE_SKUS.map((sku) => calculateSkuRow(sku, discountPct));
  const deck = buildExecutiveDeck({
    rows,
    filteredSkus: SAMPLE_SKUS,
    summary: summarizePortfolio(rows, tradeSpend),
    retailerData: groupByRetailer(rows, ['Walmart', 'Target', 'Kroger']),
    selectedSku: SAMPLE_SKUS[0],
    retailerLabel: 'All Retailers',
    discountPct,
    tradeSpend,
    constraints: CONSTRAINT_PRESETS[0].constraints,
    savedScenarios,
    customDataSource: null,
  });
  const zip = await JSZip.loadAsync((await deck.write({ outputType: 'nodebuffer' })) as Buffer);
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
  assert.equal(slides[5][0], 'Multi-SKU Optimization: Uniform vs. Optimal Mix');
  assert.equal(slides[6][0], 'Scenario Benchmarks: Net Profit Comparison');
  slides.slice(1).forEach((text, i) => assert.ok(text.includes(`${i + 2} / 7`)));
});

test('the cover names the active quick scenario, or Custom when none matches', async () => {
  assert.ok((await slideTexts(15, 3000))[0].includes('Balanced Promo'));
  assert.ok((await slideTexts(12, 3000))[0].includes('Custom'));
});

test('the optimizer slide shows ROI on total promo cost', async () => {
  const slide = (await slideTexts(15, 3000))[5];
  assert.ok(slide.includes('+17.8%'));
  assert.ok(!slide.includes('+141.6%'));
});

test('the optimizer slide never credits lower trade spend to better discounts', async () => {
  const text = (await slideTexts(15, 6500))[5].join('\n');
  assert.match(text, /\+\$171 from better discounts/);
  assert.doesNotMatch(text, /\+\$3,671/);
  assert.match(text, /saves \$3,500/);
});

test('the benchmark slide adds the current run only when it is not a quick scenario', async () => {
  const preset = (await slideTexts(15, 3000))[6];
  assert.ok(!preset.includes('Current Run (Custom)'));
  ['EDLP Baseline', 'Aggressive Q4', '-$3,316', 'Optimized Mix (Live)', '+$4,247'].forEach((t) =>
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
