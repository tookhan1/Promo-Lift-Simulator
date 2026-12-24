/**
 * ============================================================================
 * EXCEL FILE WRITER: src/utils/xlsx.ts
 * ============================================================================
 * An .xlsx file is a ZIP folder of small XML files. This writes only the parts
 * the report needs: typed cells, formulas, number formats, column widths, frozen
 * headers, input limits, named Excel tables and charts (xlsxCharts.ts). It knows nothing
 * about promos; exportWorkbook.ts decides what goes in the file.
 */

import JSZip from 'jszip';
import { type Chart, chartXml, drawingXml, type ReadCell } from './xlsxCharts.ts';

export interface CellStyle {
  bold?: boolean;
  italic?: boolean;
  /** Points. Default 11 */
  size?: number;
  /** Colors are hex without "#" */
  color?: string;
  fill?: string;
  lineBelow?: string;
  /** Excel number format, e.g. "$#,##0" */
  format?: string;
  align?: 'left' | 'center' | 'right';
  /** Space before left-aligned text, in Excel indent steps */
  indent?: number;
  wrap?: boolean;
}

export interface Cell {
  /** With a formula, this is the result shown until Excel recalculates */
  value: string | number | null;
  /** Excel formula without the "=" */
  formula?: string;
  style?: CellStyle;
}

export interface Sheet {
  name: string;
  /** Column widths in characters */
  widths: number[];
  rows: Array<Array<Cell | null>>;
  /** Makes the whole sheet one named Excel table. Row 1 must hold the column names */
  table?: { name: string; columns: Array<{ name: string; formula?: string }> };
  freezeColumns?: number;
  hideGridLines?: boolean;
  /** Row number to height in points */
  rowHeights?: Record<number, number>;
  /** Limits what can be typed into an input cell */
  inputLimits?: Array<{ cell: string; min: number; max: number; message: string }>;
  /** Cell ranges whose numbers show green above zero and red below zero */
  signColors?: string[];
  /** Cells that turn yellow when an Excel test is true, written for the first row of the range */
  highlight?: { range: string; when: string };
  charts?: Chart[];
}

export interface WorkbookContent {
  title: string;
  sheets: Sheet[];
  /** Names for single cells, usable in any formula, e.g. { Trade_Spend: "Summary!$B$6" } */
  names: Record<string, string>;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const DOC_RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const DEFAULT_COLOR = '1E293B';
const GAIN_COLOR = '047857';
const LOSS_COLOR = 'BE123C';
const HIGHLIGHT_COLOR = 'FEF08A';

/** Escapes text and drops control characters, which would make Excel reject the file */
function escapeXml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|\p{Cs}/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 0 -> A, 25 -> Z, 26 -> AA */
export function columnLetter(index: number): string {
  const rest = Math.floor(index / 26);
  return (rest > 0 ? columnLetter(rest - 1) : '') + String.fromCharCode(65 + (index % 26));
}

/** Collects the fonts, fills, borders and formats in use, and numbers each combination */
function createStyles() {
  const fonts: string[] = [];
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>', // Excel reserves the first two
  ];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const formats: string[] = [];
  const combinations: string[] = [];

  const indexIn = (list: string[], item: string) => {
    const found = list.indexOf(item);
    return found >= 0 ? found : list.push(item) - 1;
  };

  const idFor = (style: CellStyle = {}): number => {
    const font = indexIn(
      fonts,
      `<font>${style.bold ? '<b/>' : ''}${style.italic ? '<i/>' : ''}<sz val="${style.size ?? 11}"/><color rgb="FF${style.color ?? DEFAULT_COLOR}"/><name val="Calibri"/><family val="2"/></font>`,
    );
    const fill = style.fill
      ? indexIn(
          fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="FF${style.fill}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0;
    const border = style.lineBelow
      ? indexIn(
          borders,
          `<border><left/><right/><top/><bottom style="thin"><color rgb="FF${style.lineBelow}"/></bottom><diagonal/></border>`,
        )
      : 0;
    const format = style.format ? 164 + indexIn(formats, escapeXml(style.format)) : 0;
    const align =
      (style.align ? ` horizontal="${style.align}"` : '') +
      (style.indent ? ` indent="${style.indent}"` : '');
    return indexIn(
      combinations,
      `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${align}${style.wrap ? ' wrapText="1"' : ''}/></xf>`,
    );
  };
  idFor(); // Style 0 is Excel's default for untouched cells

  const list = (tag: string, items: string[]) =>
    `<${tag} count="${items.length}">${items.join('')}</${tag}>`;
  const toXml = () =>
    `${XML}<styleSheet xmlns="${MAIN}">${list(
      'numFmts',
      formats.map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${code}"/>`),
    )}${list('fonts', fonts)}${list('fills', fills)}${list('borders', borders)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list(
      'cellXfs',
      combinations,
    )}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${list(
      'dxfs',
      [
        ...[GAIN_COLOR, LOSS_COLOR].map(
          (color) => `<dxf><font><color rgb="FF${color}"/></font></dxf>`,
        ),
        `<dxf><fill><patternFill patternType="solid"><bgColor rgb="FF${HIGHLIGHT_COLOR}"/></patternFill></fill></dxf>`,
      ],
    )}</styleSheet>`;

  return { idFor, toXml };
}

function cellXml(ref: string, cell: Cell, styleId: number): string {
  const open = `<c r="${ref}" s="${styleId}"`;
  const { value, formula } = cell;
  const isEmpty = value === null || (typeof value === 'number' && !Number.isFinite(value));
  if (formula !== undefined) {
    const result = isEmpty ? '' : `<v>${escapeXml(String(value))}</v>`;
    return `${open}${typeof value === 'string' ? ' t="str"' : ''}><f>${escapeXml(formula)}</f>${result}</c>`;
  }
  if (isEmpty) return `${open}/>`;
  if (typeof value === 'number') return `${open}><v>${value}</v></c>`;
  return `${open} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value!)}</t></is></c>`;
}

/** What a tab points to in other files. The position in this list is its "rId" number */
const linkedParts = (sheet: Sheet) => [
  ...(sheet.table ? (['table'] as const) : []),
  ...(sheet.charts?.length ? (['drawing'] as const) : []),
];
const linkId = (sheet: Sheet, part: 'table' | 'drawing') =>
  `rId${linkedParts(sheet).indexOf(part) + 1}`;

function sheetXml(sheet: Sheet, isFirst: boolean, idFor: (style?: CellStyle) => number): string {
  const { rows, table, highlight, signColors = [] } = sheet;
  const lastColumn = columnLetter(sheet.widths.length - 1);
  const frozenRows = table ? 1 : 0;
  const frozenColumns = sheet.freezeColumns ?? 0;
  const pane =
    frozenRows || frozenColumns
      ? `<pane${frozenColumns ? ` xSplit="${frozenColumns}"` : ''}${frozenRows ? ` ySplit="${frozenRows}"` : ''} topLeftCell="${columnLetter(frozenColumns)}${frozenRows + 1}" activePane="${frozenColumns && frozenRows ? 'bottomRight' : frozenRows ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
      : '';

  const data = rows
    .map((cells, r) => {
      const height = sheet.rowHeights?.[r + 1];
      const body = cells
        .map((cell, c) =>
          cell ? cellXml(`${columnLetter(c)}${r + 1}`, cell, idFor(cell.style)) : '',
        )
        .join('');
      return `<row r="${r + 1}"${height ? ` ht="${height}" customHeight="1"` : ''}>${body}</row>`;
    })
    .join('');

  const limits = sheet.inputLimits ?? [];
  // Product codes are text on purpose, so hide Excel's "number stored as text" warning
  const codeColumns = table
    ? (rows[1] ?? []).flatMap((cell, c) => (cell?.style?.format === '@' ? [columnLetter(c)] : []))
    : [];

  return [
    `${XML}<worksheet xmlns="${MAIN}" xmlns:r="${DOC_RELS}">`,
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
    `<dimension ref="A1:${lastColumn}${Math.max(rows.length, 1)}"/>`,
    `<sheetViews><sheetView workbookViewId="0"${sheet.hideGridLines ? ' showGridLines="0"' : ''}${isFirst ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews>`,
    '<sheetFormatPr defaultRowHeight="18" customHeight="1"/>',
    `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`,
    `<sheetData>${data}</sheetData>`,
    ...signColors.map((range, i) => {
      const cell = range.split(/[: ]/)[0];
      const rule = (dxf: number, test: string) =>
        `<cfRule type="expression" dxfId="${dxf}" priority="${i * 2 + dxf + 1}"><formula>AND(ISNUMBER(${cell}),${cell}${escapeXml(test)})</formula></cfRule>`;
      return `<conditionalFormatting sqref="${range}">${rule(0, '>0')}${rule(1, '<0')}</conditionalFormatting>`;
    }),
    highlight
      ? `<conditionalFormatting sqref="${highlight.range}"><cfRule type="expression" dxfId="2" priority="${signColors.length * 2 + 1}"><formula>${escapeXml(highlight.when)}</formula></cfRule></conditionalFormatting>`
      : '',
    limits.length > 0
      ? `<dataValidations count="${limits.length}">${limits
          .map(
            (limit) =>
              `<dataValidation type="decimal" allowBlank="0" showErrorMessage="1" errorTitle="Not allowed" error="${escapeXml(limit.message)}" sqref="${limit.cell}"><formula1>${limit.min}</formula1><formula2>${limit.max}</formula2></dataValidation>`,
          )
          .join('')}</dataValidations>`
      : '',
    '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>',
    '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>',
    codeColumns.length > 0
      ? `<ignoredErrors>${codeColumns.map((c) => `<ignoredError sqref="${c}2:${c}${rows.length}" numberStoredAsText="1"/>`).join('')}</ignoredErrors>`
      : '',
    sheet.charts?.length ? `<drawing r:id="${linkId(sheet, 'drawing')}"/>` : '',
    table
      ? `<tableParts count="1"><tablePart r:id="${linkId(sheet, 'table')}"/></tableParts>`
      : '',
    '</worksheet>',
  ].join('');
}

function tableXml(sheet: Sheet, id: number): string {
  const { name, columns } = sheet.table!;
  const ref = `A1:${columnLetter(columns.length - 1)}${sheet.rows.length}`;
  const columnXml = columns
    .map((column, i) => {
      const open = `<tableColumn id="${i + 1}" name="${escapeXml(column.name)}"`;
      // Lets Excel fill the formula down by itself when someone adds a row
      return column.formula
        ? `${open}><calculatedColumnFormula>${escapeXml(column.formula)}</calculatedColumnFormula></tableColumn>`
        : `${open}/>`;
    })
    .join('');
  return `${XML}<table xmlns="${MAIN}" id="${id}" name="${name}" displayName="${name}" ref="${ref}" totalsRowShown="0"><autoFilter ref="${ref}"/><tableColumns count="${columns.length}">${columnXml}</tableColumns><tableStyleInfo showFirstColumn="0" showLastColumn="0" showRowStripes="0" showColumnStripes="0"/></table>`;
}

const relationships = (items: string[]) =>
  `${XML}<Relationships xmlns="${PACKAGE_RELS}">${items.join('')}</Relationships>`;
const relationship = (id: string, type: string, target: string) =>
  `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;

/** Builds the .xlsx file in memory */
export async function buildXlsx({ title, sheets, names }: WorkbookContent): Promise<Uint8Array> {
  const zip = new JSZip();
  const styles = createStyles();
  const sheetFiles = sheets.map((sheet, i) => sheetXml(sheet, i === 0, styles.idFor));
  const tableSheets = sheets.filter((sheet) => sheet.table);
  const chartSheets = sheets.filter((sheet) => sheet.charts?.length);
  const charts = chartSheets.flatMap((sheet) => sheet.charts!);
  const quoted = (name: string) => `'${name.replace(/'/g, "''")}'`;

  zip.file(
    '[Content_Types].xml',
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CONTENT}.worksheet+xml"/>`).join('')}${tableSheets.map((_, i) => `<Override PartName="/xl/tables/table${i + 1}.xml" ContentType="${CONTENT}.table+xml"/>`).join('')}${chartSheets.map((_, i) => `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('')}${charts.map((_, i) => `<Override PartName="/xl/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('')}</Types>`,
  );
  zip.file(
    '_rels/.rels',
    relationships([
      relationship('rId1', `${DOC_RELS}/officeDocument`, 'xl/workbook.xml'),
      relationship(
        'rId2',
        'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
        'docProps/core.xml',
      ),
    ]),
  );
  zip.file(
    'docProps/core.xml',
    `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapeXml(title)}</dc:title></cp:coreProperties>`,
  );
  zip.file(
    'xl/workbook.xml',
    `${XML}<workbook xmlns="${MAIN}" xmlns:r="${DOC_RELS}"><sheets>${sheets
      .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets><definedNames>${sheets
      .flatMap((s, i) =>
        s.table
          ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escapeXml(quoted(s.name))}!$1:$1</definedName>`
          : [],
      )
      .join('')}${Object.entries(names)
      .map(([name, ref]) => `<definedName name="${name}">${escapeXml(ref)}</definedName>`)
      .join('')}</definedNames><calcPr calcId="191029"/></workbook>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    relationships([
      ...sheets.map((_, i) =>
        relationship(`rId${i + 1}`, `${DOC_RELS}/worksheet`, `worksheets/sheet${i + 1}.xml`),
      ),
      relationship(`rId${sheets.length + 1}`, `${DOC_RELS}/styles`, 'styles.xml'),
    ]),
  );
  zip.file('xl/styles.xml', styles.toXml());
  sheetFiles.forEach((xml, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, xml));
  tableSheets.forEach((sheet, i) => {
    zip.file(`xl/tables/table${i + 1}.xml`, tableXml(sheet, i + 1));
  });

  /** Charts store what their cells hold now, for when Excel does not calculate */
  const readCell: ReadCell = (name, column, row) => {
    const cells = sheets.find((sheet) => sheet.name === name)?.rows[row - 1] ?? [];
    return cells.find((_, c) => columnLetter(c) === column)?.value ?? null;
  };
  charts.forEach((chart, i) =>
    zip.file(`xl/charts/chart${i + 1}.xml`, chartXml(chart, readCell, escapeXml)),
  );
  chartSheets.forEach((sheet, i) => {
    zip.file(`xl/drawings/drawing${i + 1}.xml`, drawingXml(sheet.charts!, escapeXml));
    zip.file(
      `xl/drawings/_rels/drawing${i + 1}.xml.rels`,
      relationships(
        sheet.charts!.map((chart, n) =>
          relationship(`rId${n + 1}`, `${DOC_RELS}/chart`, `../charts/chart${charts.indexOf(chart) + 1}.xml`),
        ),
      ),
    );
  });

  sheets.forEach((sheet, i) => {
    const links = linkedParts(sheet).map((part) =>
      relationship(
        linkId(sheet, part),
        `${DOC_RELS}/${part}`,
        part === 'table'
          ? `../tables/table${tableSheets.indexOf(sheet) + 1}.xml`
          : `../drawings/drawing${chartSheets.indexOf(sheet) + 1}.xml`,
      ),
    );
    if (links.length > 0) {
      zip.file(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, relationships(links));
    }
  });

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
