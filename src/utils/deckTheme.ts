/**
 * Shared look for the PowerPoint export: colors, fonts, slide header and footer,
 * KPI cards and table cells. Like a PowerPoint slide master, kept in one place.
 */

import type PptxGenJS from 'pptxgenjs';

/** Dark slate deck palette (hex without "#") */
export const COLORS = {
  canvas: '0B1120', // Slide background
  surface: '131C2E', // Cards and even table rows
  surfaceAlt: '0F172A', // Table headers and odd rows
  border: '334155',
  textPrimary: 'F1F5F9',
  textSecondary: 'CBD5E1',
  textMuted: '94A3B8',
  sky: '38BDF8', // Promo accent
  emerald: '34D399', // Better
  amber: 'FBBF24', // Spend / caution
  rose: 'FB7185', // Worse
  slateBar: '64748B', // Baseline bars
};

/** Like the page: narrow and heavy titles, normal width text. Both come with Office */
export const TITLE_FONT = 'Arial Narrow';
export const FONT = 'Arial';

/** Picks the better / worse / no-change color for a signed number */
export function signColor(value: number, neutral = COLORS.textMuted): string {
  if (value > 0) return COLORS.emerald;
  if (value < 0) return COLORS.rose;
  return neutral;
}

/** What every slide after the cover repeats */
export interface DeckInfo {
  totalSlides: number;
  dateStamp: string;
  /** Discount, trade spend and retailer picked on the page */
  promo: string;
}

/** Dark background, the chosen promo, title, subtitle, divider and numbered footer */
export function applyContentChrome(
  slide: PptxGenJS.Slide,
  title: string,
  subtitle: string,
  slideNumber: number,
  { totalSlides, dateStamp, promo }: DeckInfo
): void {
  const text = { x: 0.55, w: 8.9, fontFace: FONT, margin: 0 };
  slide.background = { color: COLORS.canvas };
  slide.addText(`Your promo: ${promo}`, { ...text, y: 0.15, h: 0.2, fontSize: 10, bold: true, color: COLORS.sky });
  slide.addText(title, { ...text, y: 0.36, h: 0.38, fontFace: TITLE_FONT, fontSize: 21, bold: true, color: COLORS.textPrimary });
  slide.addText(subtitle, { ...text, y: 0.75, h: 0.24, fontSize: 9.5, color: COLORS.textMuted });
  slide.addShape('rect', {
    x: 0.55,
    y: 1.05,
    w: 8.9,
    h: 0.015,
    fill: { color: COLORS.border },
    line: { color: COLORS.border, width: 0 },
  });
  const footer = { y: 5.26, h: 0.24, fontFace: FONT, fontSize: 8.5, color: COLORS.textMuted, margin: 0 };
  slide.addText(`CPG Promo Lift & Margin Simulator  ·  Exported ${dateStamp}`, { ...footer, x: 0.55, w: 7.2 });
  slide.addText(`${slideNumber} / ${totalSlides}`, { ...footer, x: 8.45, w: 1, align: 'right' });
}

export interface KpiCard {
  label: string;
  value: string;
  sub: string;
  accent: string;
}

/** A row of four equal KPI cards */
export function addKpiCards(slide: PptxGenJS.Slide, cards: KpiCard[], y: number, h: number): void {
  const gap = 0.2;
  const w = (8.9 - gap * 3) / 4;
  cards.forEach((card, idx) => {
    const x = 0.55 + idx * (w + gap);
    const text = { x: x + 0.15, w: w - 0.3, fontFace: FONT, margin: 0 };
    slide.addShape('roundRect', {
      x,
      y,
      w,
      h,
      rectRadius: 0.08,
      fill: { color: COLORS.surface },
      line: { color: COLORS.border, width: 0.75 },
    });
    slide.addText(card.label, { ...text, y: y + 0.12, h: 0.24, fontSize: 9, color: COLORS.textMuted });
    slide.addText(card.value, { ...text, y: y + 0.37, h: 0.38, fontSize: 21, bold: true, color: card.accent });
    slide.addText(card.sub, { ...text, y: y + h - 0.33, h: 0.24, fontSize: 8.2, color: COLORS.textSecondary });
  });
}

export type CellStyle = PptxGenJS.TableCellProps;

/** Header cells. Labels starting with ">" are right-aligned, for number columns */
export function headerCells(labels: string[], fontSize: number): PptxGenJS.TableRow {
  return labels.map((label) => ({
    text: label.replace(/^>/, ''),
    options: {
      bold: true,
      fill: { color: COLORS.surfaceAlt },
      color: COLORS.textMuted,
      fontSize,
      ...(label.startsWith('>') ? { align: 'right' as const } : {}),
    },
  }));
}

/** Left-aligned text cell and right-aligned number cell for one table row */
export function rowCells(rowIndex: number, fillOverride?: string) {
  const fill = {
    color: fillOverride ?? (rowIndex % 2 === 0 ? COLORS.surface : COLORS.surfaceAlt),
  };
  return {
    text: (text: string, color = COLORS.textSecondary, style: CellStyle = {}): PptxGenJS.TableCell => ({
      text,
      options: { fill, color, ...style },
    }),
    num: (text: string, color = COLORS.textSecondary, style: CellStyle = {}): PptxGenJS.TableCell => ({
      text,
      options: { fill, color, align: 'right', ...style },
    }),
  };
}

export const TABLE_STYLE = {
  x: 0.55,
  w: 8.9,
  fontFace: FONT,
  border: { type: 'solid' as const, color: COLORS.border, pt: 0.5 },
  valign: 'middle' as const,
};

/** One quiet line under a table */
export function addTableNote(slide: PptxGenJS.Slide, text: string, color = COLORS.textMuted): void {
  slide.addText(text, { x: 0.55, y: 4.92, w: 8.9, h: 0.26, fontFace: FONT, fontSize: 8.4, color, margin: 0 });
}
