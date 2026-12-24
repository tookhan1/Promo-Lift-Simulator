import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCsvTemplate, parseAndCleanSkuCsv } from '../src/utils/csvIngest.ts';

const HEADER =
  'sku_id,sku_name,category,retailer,base_price,unit_cost,baseline_weekly_units,lift_multiplier,planned_discount_pct';
const load = (...rows: string[]) => parseAndCleanSkuCsv([HEADER, ...rows].join('\n'));
const GOOD = 'A1,Test Soda,Beverages,Walmart,6.49,2.75,4000,3.6,15';

test('the same SKU at three retailers loads as three rows', () => {
  const r = load(
    '012345678901,Test Soda,Beverages,Walmart,6.49,2.75,4000,3.6,15',
    '012345678901,Test Soda,Beverages,Target,6.49,2.75,3000,3.6,15',
    '012345678901,Test Soda,Beverages,Kroger,6.49,2.75,2000,3.6,15'
  );
  assert.equal(r.skus.length, 3);
  assert.equal(r.skus.reduce((n, s) => n + s.baselineWeeklyUnits, 0), 9000);
  assert.equal(r.skus[0].id, '012345678901');
  assert.deepEqual(r.replacedRows, []);
});

test('a true duplicate keeps the latest row and names the replaced one', () => {
  const r = load(GOOD, 'a1,Test Soda New,Beverages,walmart,7.49,2.75,4100,3.6,15');
  assert.equal(r.skus.length, 1);
  assert.equal(r.skus[0].basePrice, 7.49);
  assert.deepEqual(r.replacedRows, ['Row 3 replaced row 2: a1 at Walmart.']);
});

test('decimal commas are skipped, thousands commas are accepted', () => {
  const bad = load('A1,Soda,Beverages,Walmart,"6,49",2.75,4000,3.6,15');
  assert.equal(bad.skus.length, 0);
  assert.match(bad.rowWarnings[0], /base_price "6,49"/);
  const good = load('A1,Soda,Beverages,Walmart,"$1,234.50",2.75,"4,200",3.6x,15%');
  assert.equal(good.skus[0].basePrice, 1234.5);
  assert.equal(good.skus[0].baselineWeeklyUnits, 4200);
});

test('a SKU ID shortened by Excel is skipped', () => {
  const r = load('1.23457E+11,Soda,Beverages,Walmart,6.49,2.75,4000,3.6,15', GOOD);
  assert.deepEqual(r.skus.map((s) => s.id), ['A1']);
  assert.match(r.rowWarnings[0], /Row 2 .*1\.23457E\+11.*Text/);
});

test('an unclosed quote stops the import and names the row', () => {
  const r = load(GOOD, 'A2,"Soda 12pk,Beverages,Walmart,6,2,10,3,15', 'A3,Oats,Food,Kroger,5,2,8,3,15');
  assert.equal(r.skus.length, 0);
  assert.match(r.fatalErrors[0], /row 3/i);
});

test('an inch mark inside a name is not treated as an opening quote', () => {
  const r = load('A1,Pizza 12" Cheese,Frozen,Walmart,6.49,2.75,4000,3.6,15', 'A2,Oats,Food,Kroger,5,2,8,3,15');
  assert.equal(r.skus.length, 2);
  assert.equal(r.skus[0].name, 'Pizza 12" Cheese');
});

test('quoted commas and doubled quotes still parse', () => {
  const r = load('A1,"Chips, ""Sea"" Salt",Snacks,Target,4,2,900,3,15');
  assert.equal(r.skus[0].name, 'Chips, "Sea" Salt');
});

test('suspicious values load with a warning', () => {
  const r = load(
    'A1,Costly,Food,Walmart,2,5,100,3,15',
    'A2,Lifty,Food,Walmart,6,3,100,360%,15',
    'A3,Empty,Food,Walmart,6,3,0,3,15',
    'A4,Fraction,Food,Walmart,6,3,100,3,0.15'
  );
  assert.equal(r.skus.length, 4);
  assert.equal(r.valueWarnings.length, 4);
  ['unit_cost', 'lift_multiplier', 'baseline_weekly_units', 'planned_discount_pct'].forEach((c, i) =>
    assert.match(r.valueWarnings[i], new RegExp(c))
  );
});

test('an unusable planned discount falls back to 15 with a warning', () => {
  const r = load('A1,Soda,Food,Walmart,6,3,100,3,abc');
  assert.equal(r.skus[0].promoDiscountPct, 15);
  assert.match(r.valueWarnings[0], /planned_discount_pct "abc"/);
});

test('semicolon and tab files get a plain separator message', () => {
  for (const sep of [';', '\t']) {
    const r = parseAndCleanSkuCsv(`${HEADER}\n${GOOD}`.replaceAll(',', sep));
    assert.match(r.fatalErrors[0], /separated by (semicolons|tabs)/);
  }
});

test('retailer names keep acronyms and apostrophes readable', () => {
  const r = load(
    'A1,X,Food,HEB,6,3,100,3,15',
    'A2,X,Food,heb,6,3,100,3,15',
    "A3,X,Food,trader joe's,6,3,100,3,15",
    'A4,X,Food,WALMART,6,3,100,3,15',
    'A5,X,Food,Walmart,6,3,100,3,15'
  );
  assert.deepEqual(r.skus.map((s) => s.retailer), ['HEB', 'HEB', "Trader Joe's", 'Walmart', 'Walmart']);
});

test('rows read always equals loaded + skipped + replaced', () => {
  const r = load(GOOD, GOOD, 'A2,Bad,Food,Walmart,abc,3,100,3,15', '', 'A3,Oats,Food,Kroger,5,2,8,3,15');
  assert.equal(r.totalRowsRead, 4);
  assert.equal(r.skus.length + r.rowWarnings.length + r.replacedRows.length, 4);
});

test('the built-in template loads with no warnings', () => {
  const r = parseAndCleanSkuCsv(buildCsvTemplate());
  assert.equal(r.skus.length, 3);
  assert.deepEqual([r.fatalErrors, r.rowWarnings, r.valueWarnings, r.replacedRows], [[], [], [], []]);
});

test('codes that may have lost a leading zero in Excel are flagged once, not per row', () => {
  const r = load(
    '12345678901,Chips,Snacks,Walmart,4.00,2.00,100,2.0,15',
    '12345678902,Dip,Snacks,Walmart,4.00,2.00,100,2.0,15',
    '012345678903,Salsa,Snacks,Walmart,4.00,2.00,100,2.0,15'
  );
  assert.equal(r.skus.length, 3);
  assert.equal(r.valueWarnings.length, 1);
  assert.match(r.valueWarnings[0], /^2 SKU IDs have 11 digits \(such as 12345678901\)\./);
  assert.match(r.valueWarnings[0], /Excel dropped the zero at the start/);
});
