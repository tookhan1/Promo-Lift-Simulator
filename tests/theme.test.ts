import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { THEME_STORAGE_KEY } from '../src/hooks/useTheme.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('src/index.css');

/** Color tokens inside one CSS block, e.g. { ink: "#eef5f2" } */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block`);
  const block = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries(
    [...block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6,8});/g)].map((m) => [m[1], m[2]])
  );
}
const modes = { dark: tokens('@theme'), light: tokens(':root[data-theme="light"]') };

/** WCAG contrast ratio of two colors, from 1 to 21 */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test('dark and light mode define the same colors', () => {
  assert.ok(Object.keys(modes.dark).length > 10);
  assert.deepEqual(Object.keys(modes.light).sort(), Object.keys(modes.dark).sort());
});

test('text is readable in both modes', () => {
  const pairs: Array<[text: string, backgrounds: string[]]> = [
    ['ink', ['page', 'rail', 'field', 'tag-wash']],
    ['steel', ['page', 'rail', 'field', 'tag-wash']],
    ['gain', ['page', 'field', 'tag-wash']],
    ['loss', ['page', 'field', 'tag-wash']],
    ['caution', ['page', 'field']],
    ['page', ['ink']], // buttons and picked options
    ['tag-ink', ['tag', 'paper']], // the shelf tag
    ['brand-ink', ['brand']], // the header
  ];
  for (const [mode, color] of Object.entries(modes)) {
    for (const [text, backgrounds] of pairs) {
      for (const background of backgrounds) {
        const ratio = contrast(color[text], color[background]);
        assert.ok(ratio >= 4.5, `${mode}: ${text} on ${background} is ${ratio.toFixed(1)}`);
      }
    }
  }
});

test('the page applies a saved light mode before anything is drawn', () => {
  const html = read('index.html');
  assert.ok(html.indexOf(THEME_STORAGE_KEY) > 0);
  assert.ok(html.indexOf(THEME_STORAGE_KEY) < html.indexOf('<body'));
});

test('components only use theme colors, so nothing is stuck in one mode', () => {
  for (const name of ['App', 'components/ui', 'components/ShelfTag', 'components/ProfitCurve',
    'components/RetailerRevenueChart', 'components/MarginSensitivityChart', 'components/SkuTable',
    'components/ScenarioPlannerTab', 'components/DataImportModal', 'components/StackExplainerDrawer']) {
    const fixed = read(`src/${name}.tsx`).match(/\b(?:bg|text|border|fill|stroke)-(?:white|black)\b|'white'|#[0-9a-f]{6}\b/g);
    assert.equal(fixed, null, `${name}: ${fixed}`);
  }
});
