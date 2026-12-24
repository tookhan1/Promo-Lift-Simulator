/**
 * ============================================================================
 * EXCEL CHARTS: src/utils/xlsxCharts.ts
 * ============================================================================
 * Real Excel charts for the file writer in xlsx.ts. A chart does not hold its own
 * numbers: it points at cells, so it moves when those cells recalculate, and it can
 * be edited in Excel like any other chart. The values are also stored in the chart
 * for Protected View, where Excel calculates nothing.
 */

/** Cells of one column on a tab. Leave out `to` for a single cell */
export interface ChartCells {
  sheet: string;
  column: string;
  from: number;
  to?: number;
}

export interface ChartSeries {
  /** Cell that holds the series name */
  name: ChartCells;
  x: ChartCells;
  y: ChartCells;
  /** Color as hex without "#" */
  color: string;
  /** "point" draws one big dot with a name and value tag, "labels" writes the value on each column */
  show?: 'point' | 'labels';
}

export interface Chart {
  kind: 'line' | 'columns';
  title: string;
  /** Said by screen readers */
  altText: string;
  xTitle?: string;
  yTitle?: string;
  series: ChartSeries[];
  /** Number formats of the axes and labels, e.g. "0%" */
  xFormat?: string;
  yFormat: string;
  labelFormat?: string;
  /** Fixed range of the x axis of a line chart */
  xRange?: { min: number; max: number; step: number };
  /** Top left cell and the cell just past the bottom right corner, counted from 0 */
  place: { fromColumn: number; fromRow: number; toColumn: number; toRow: number };
}

/** Finds what a cell holds at the moment of export */
export type ReadCell = (sheet: string, column: string, row: number) => string | number | null;

const CHART = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PLACEMENT = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const TEXT = '475569';
const TITLE = '1E293B';
const GRID = 'E2E8F0';
const AXIS = '94A3B8';
/** The page's shelf tag: yellow with dark green text */
const TAG = 'FFD21A';
const TAG_INK = '12382F';

const fill = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
const line = (color: string, points: number) =>
  `<a:ln w="${Math.round(points * 12700)}" cap="rnd">${fill(color)}<a:round/></a:ln>`;
const NO_LINE = '<a:ln><a:noFill/></a:ln>';

const letters = (size: number, color: string, bold = false) =>
  `sz="${size * 100}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="Calibri"/>`;
const textStyle = (size: number, color: string, bold = false) =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr ${letters(size, color, bold)}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;

export function chartXml(chart: Chart, readCell: ReadCell, escapeXml: (text: string) => string): string {
  const title = (text: string, size: number, color: string, bold: boolean) =>
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr ${letters(size, color, bold)}</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" ${letters(size, color, bold)}</a:rPr><a:t>${escapeXml(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;

  /** A reference to cells, plus what they hold right now */
  const reference = ({ sheet, column, from, to = from }: ChartCells, type: 'str' | 'num') => {
    const single = `$${column}$${from}`;
    const range = to === from ? single : `${single}:$${column}$${to}`;
    const points = Array.from({ length: to - from + 1 }, (_, i) => {
      const value = readCell(sheet, column, from + i);
      return value === null ? '' : `<c:pt idx="${i}"><c:v>${escapeXml(String(value))}</c:v></c:pt>`;
    });
    return `<c:${type}Ref><c:f>${escapeXml(`'${sheet.replace(/'/g, "''")}'!${range}`)}</c:f><c:${type}Cache>${type === 'num' ? '<c:formatCode>General</c:formatCode>' : ''}<c:ptCount val="${points.length}"/>${points.join('')}</c:${type}Cache></c:${type}Ref>`;
  };

  const labels = (isTag: boolean) =>
    `<c:dLbls><c:numFmt formatCode="${escapeXml(chart.labelFormat ?? chart.yFormat)}" sourceLinked="0"/><c:spPr>${isTag ? fill(TAG) + line(TAG_INK, 1) : `<a:noFill/>${NO_LINE}`}</c:spPr>${isTag ? textStyle(11, TAG_INK, true) : textStyle(9, TITLE, true)}<c:dLblPos val="${isTag ? 't' : 'outEnd'}"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="${isTag ? 1 : 0}"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>${isTag ? '<c:separator>: </c:separator>' : ''}</c:dLbls>`;

  const isLine = chart.kind === 'line';
  const series = chart.series
    .map((s, i) => {
      const start = `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${reference(s.name, 'str')}</c:tx>`;
      if (!isLine) {
        return `${start}<c:spPr>${fill(s.color)}${NO_LINE}</c:spPr><c:invertIfNegative val="0"/>${s.show === 'labels' ? labels(false) : ''}<c:cat>${reference(s.x, 'str')}</c:cat><c:val>${reference(s.y, 'num')}</c:val></c:ser>`;
      }
      const isPoint = s.show === 'point';
      const marker = isPoint
        ? `<c:marker><c:symbol val="circle"/><c:size val="12"/><c:spPr>${fill(s.color)}${line(TAG_INK, 2)}</c:spPr></c:marker>${labels(true)}`
        : '<c:marker><c:symbol val="none"/></c:marker>';
      return `${start}<c:spPr>${isPoint ? NO_LINE : line(s.color, 2.25)}</c:spPr>${marker}<c:xVal>${reference(s.x, 'num')}</c:xVal><c:yVal>${reference(s.y, 'num')}</c:yVal><c:smooth val="0"/></c:ser>`;
    })
    .join('');

  // Few groups get slim columns with air around them, many groups get less air
  const groups = (chart.series[0].x.to ?? chart.series[0].x.from) - chart.series[0].x.from + 1;
  const gap = Math.min(500, Math.max(80, 600 - 100 * groups));
  const plot = isLine
    ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${series}<c:axId val="1"/><c:axId val="2"/></c:scatterChart>`
    : `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series}<c:gapWidth val="${gap}"/><c:overlap val="-6"/><c:axId val="1"/><c:axId val="2"/></c:barChart>`;

  const axisTitle = (text?: string) => (text ? title(text, 10, TEXT, false) : '');
  const { min, max, step } = chart.xRange ?? {};
  const range = chart.xRange ? `<c:max val="${max}"/><c:min val="${min}"/>` : '';
  // Labels stay at the bottom ("low") when the curve goes below zero
  const xAxis = `<c:axId val="1"/><c:scaling><c:orientation val="minMax"/>${range}</c:scaling><c:delete val="0"/><c:axPos val="b"/>${axisTitle(chart.xTitle)}<c:numFmt formatCode="${escapeXml(chart.xFormat ?? 'General')}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr>${line(AXIS, 1)}</c:spPr>${textStyle(10, TEXT)}<c:crossAx val="2"/><c:crosses val="autoZero"/>`;
  const yAxis = `<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr>${line(GRID, 0.75)}</c:spPr></c:majorGridlines>${axisTitle(chart.yTitle)}<c:numFmt formatCode="${escapeXml(chart.yFormat)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr>${NO_LINE}</c:spPr>${textStyle(10, TEXT)}<c:crossAx val="1"/><c:crosses val="autoZero"/><c:crossBetween val="${isLine ? 'midCat' : 'between'}"/></c:valAx>`;
  const axes = isLine
    ? `<c:valAx>${xAxis}<c:crossBetween val="midCat"/>${step ? `<c:majorUnit val="${step}"/>` : ''}</c:valAx>${yAxis}`
    : `<c:catAx>${xAxis}<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>${yAxis}`;

  // The dot on a line chart carries its own name, so only columns need a legend
  const legend = isLine
    ? ''
    : `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${textStyle(10, TEXT)}</c:legend>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="${CHART}" xmlns:a="${DRAWING}" xmlns:r="${RELATIONS}"><c:roundedCorners val="0"/><c:chart>${title(chart.title, 13, TITLE, true)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}${axes}<c:spPr><a:noFill/>${NO_LINE}</c:spPr></c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>${fill('FFFFFF')}${line(GRID, 1)}</c:spPr></c:chartSpace>`;
}

/** Where each chart sits on its tab. Chart number n is relationship "rId<n>" of this file */
export function drawingXml(charts: Chart[], escapeXml: (text: string) => string): string {
  const corner = (tag: 'from' | 'to', column: number, row: number) =>
    `<xdr:${tag}><xdr:col>${column}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;
  const anchors = charts.map(({ title, altText, place }, i) => {
    const corners =
      corner('from', place.fromColumn, place.fromRow) + corner('to', place.toColumn, place.toRow);
    return `<xdr:twoCellAnchor editAs="oneCell">${corners}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${escapeXml(title)}" descr="${escapeXml(altText)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${CHART}"><c:chart xmlns:c="${CHART}" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="${PLACEMENT}" xmlns:a="${DRAWING}" xmlns:r="${RELATIONS}">${anchors.join('')}</xdr:wsDr>`;
}
