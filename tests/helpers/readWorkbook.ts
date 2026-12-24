import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { type SKU } from '../../src/data/skus.ts';
import { buildReportWorkbook } from '../../src/utils/exportWorkbook.ts';
import { CONSTRAINT_PRESETS, type SavedScenario } from '../../src/utils/optimizer.ts';
import { calculateSkuRow, summarizePortfolio } from '../../src/utils/promoMath.ts';

export interface ReadCell {
  value: string;
  formula?: string;
  isText: boolean;
  /** Excel number format, e.g. "0.00" */
  format: string;
}
export type ReadSheet = Record<string, ReadCell>;

export const plain = (xml: string) =>
  xml.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');

export interface Picks {
  discountPct: number;
  tradeSpend: number;
  retailer?: string;
  savedScenarios?: SavedScenario[];
}

/** Builds the real .xlsx the way the page does, opens it, and returns its cells by tab and address */
export async function openReport(skus: SKU[], { discountPct, tradeSpend, retailer, savedScenarios = [] }: Picks) {
  const inView = retailer ? skus.filter((s) => s.retailer === retailer) : skus;
  const rows = inView.map((s) => calculateSkuRow(s, discountPct));
  const summary = summarizePortfolio(rows, tradeSpend);
  const zip = await JSZip.loadAsync(
    await buildReportWorkbook({
      rows, filteredSkus: inView, summary, retailerLabel: retailer ?? 'All Retailers', discountPct, tradeSpend,
      constraints: CONSTRAINT_PRESETS[0].constraints, savedScenarios, customDataSource: null,
    })
  );
  const text = (path: string) => zip.file(path)!.async('string');

  const styles = await text('xl/styles.xml');
  const codes = new Map([...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g)].map((m) => [m[1], plain(m[2])]));
  const formats = [...styles.split('<cellXfs')[1].matchAll(/<xf numFmtId="(\d+)"/g)].map((m) => codes.get(m[1]) ?? 'General');

  const tabs = [...(await text('xl/workbook.xml')).matchAll(/<sheet ([^>]+)\/>/g)].map((m) => ({
    name: plain(m[1].match(/name="([^"]+)"/)![1]),
    isHidden: /state="/.test(m[1]),
  }));
  const sheets: Record<string, ReadSheet> = {};
  for (const [i, { name }] of tabs.entries()) {
    const xml = await text(`xl/worksheets/sheet${i + 1}.xml`);
    sheets[name] = Object.fromEntries(
      [...xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)>(?:<f>([^<]*)<\/f>)?(?:<v>([^<]*)<\/v>|<is><t[^>]*>([^<]*)<\/t><\/is>)?<\/c>/g)].map(
        ([, ref, attrs, formula, v, t]) => [
          ref,
          {
            value: plain(v ?? t ?? ''),
            formula: formula && plain(formula),
            isText: /t="(inlineStr|str)"/.test(attrs),
            format: formats[Number(attrs.match(/s="(\d+)"/)![1])],
          },
        ]
      )
    );
  }
  return { zip, text, tabs, names: tabs.map((t) => t.name), sheets, summary, rows };
}

/** Letter of the column with this name in row 1 */
export function column(sheet: ReadSheet, header: string): string {
  const ref = Object.keys(sheet).find((r) => /^[A-Z]+1$/.test(r) && sheet[r].value === header);
  assert.ok(ref, `column ${header}`);
  return ref.replace(/\d+/, '');
}

/** Values in one column, without its name */
export function columnValues(sheet: ReadSheet, header: string): string[] {
  const letter = column(sheet, header);
  return Object.keys(sheet)
    .filter((ref) => ref.replace(/\d+/, '') === letter && ref !== `${letter}1`)
    .map((ref) => sheet[ref].value);
}

/** Label in column A to the cell next to it */
export function nextTo(sheet: ReadSheet, label: string, col = 'B'): ReadCell {
  const [ref] = Object.entries(sheet).find(([r, c]) => /^A\d+$/.test(r) && c.value === label) ?? assert.fail(label);
  return sheet[ref.replace('A', col)];
}

/**
 * What Excel writes with Save As > CSV UTF-8: the text each cell SHOWS, so number formats matter.
 * Only knows the plain formats a data tab should use; anything else fails the test.
 */
export function saveAsCsv(sheet: ReadSheet): string {
  const shown = ({ value, isText, format }: ReadCell) => {
    if (isText || value === '') return value;
    if (format === 'General') return String(Number(Number(value).toPrecision(10)));
    assert.match(format, /^0(\.0+)?$/, `"${format}" would put symbols in the CSV`);
    return Number(value).toFixed(format.split('.')[1]?.length ?? 0);
  };
  const lines: string[][] = [];
  for (const [ref, cell] of Object.entries(sheet)) {
    const row = Number(ref.replace(/\D+/, '')) - 1;
    const text = shown(cell);
    (lines[row] ??= []).push(/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
  }
  return `\uFEFF${lines.map((cells) => cells.join(',')).join('\r\n')}\r\n`;
}
