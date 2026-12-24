import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8');

/** Color tokens inside one CSS block, e.g. { ink: "#eef5f2" } */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block`);
  const block = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries(
    [...block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6,8});/g)].map((m) => [m[1], m[2]])
  );
}

/** The colors of the page in both modes */
export const modes = { dark: tokens('@theme'), light: tokens(':root[data-theme="light"]') };
