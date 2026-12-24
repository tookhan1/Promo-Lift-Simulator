/**
 * Net incremental profit at every discount from 0% to 40%, for the SKUs in view.
 * Think of it as an Excel one-variable data table you can grab: dragging the yellow
 * handle sets the same discount as the slider.
 */

import { type PointerEvent, useMemo, useRef, useState } from 'react';
import { type SKU } from '../data/skus.ts';
import { useElementWidth } from '../hooks/useElementWidth.ts';
import {
  buildNetProfitCurve,
  findProfitableRange,
  formatCurrency,
  formatSignedCurrency,
} from '../utils/promoMath.ts';
import { formatAxisDollars, getNiceTicks } from '../utils/chartScale.ts';
import { Button, SectionHeading } from './ui.tsx';

const MAX_DISCOUNT = 40;
const HEIGHT = 330;
const MARGIN = { top: 34, right: 16, bottom: 46, left: 64 };

interface ProfitCurveProps {
  skus: SKU[];
  tradeSpend: number;
  discountPct: number;
  onChangeDiscount: (discountPct: number) => void;
}

export function ProfitCurve({ skus, tradeSpend, discountPct, onChangeDiscount }: ProfitCurveProps) {
  const [containerRef, width] = useElementWidth<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverPct, setHoverPct] = useState<number | null>(null);

  const curve = useMemo(() => buildNetProfitCurve(skus, tradeSpend), [skus, tradeSpend]);
  const range = useMemo(() => findProfitableRange(curve), [curve]);

  const values = curve.map((p) => p.netIncrementalProfit);
  const ticks = getNiceTicks(Math.min(...values, 0), Math.max(...values, 0), 5);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];

  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (pct: number) => MARGIN.left + (pct / MAX_DISCOUNT) * plotWidth;
  const y = (value: number) => MARGIN.top + ((yMax - value) / (yMax - yMin)) * plotHeight;

  const line = curve
    .map(
      (p, i) =>
        `${i ? 'L' : 'M'}${x(p.discountPct).toFixed(1)},${y(p.netIncrementalProfit).toFixed(1)}`,
    )
    .join(' ');
  const area = `${line} L${x(MAX_DISCOUNT)},${y(0)} L${x(0)},${y(0)} Z`;

  const current = curve[discountPct];
  const currentX = x(discountPct);
  const currentY = y(current.netIncrementalProfit);
  const labelOnLeft = discountPct > 26;

  const pctFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return discountPct;
    const ratio = (event.clientX - box.left - MARGIN.left) / plotWidth;
    return Math.round(Math.min(1, Math.max(0, ratio)) * MAX_DISCOUNT);
  };

  const hovered =
    hoverPct !== null && !isDragging && hoverPct !== discountPct ? curve[hoverPct] : null;

  let insight: string;
  if (!range) {
    insight =
      tradeSpend > 0
        ? `No discount up to ${MAX_DISCOUNT}% earns back ${formatCurrency(tradeSpend)} of trade spend here.`
        : 'No discount beats the everyday price for these SKUs.';
  } else {
    const span =
      range.fromPct === range.toPct
        ? `Only ${range.fromPct}% off beats no promo.`
        : `Anything from ${range.fromPct}% to ${range.toPct}% off beats no promo.`;
    insight = `${span} The best is ${range.best.discountPct}%, at ${formatSignedCurrency(range.best.netIncrementalProfit)} a week.`;
  }

  return (
    <section aria-labelledby="profit-curve-title">
      <SectionHeading
        title={<span id="profit-curve-title">Profit at every discount</span>}
        aside={
          // Stays in place at the best discount, so the chart never jumps mid-drag
          range ? (
            <Button
              disabled={range.best.discountPct === discountPct}
              onClick={() => onChangeDiscount(range.best.discountPct)}
            >
              {range.best.discountPct === discountPct
                ? 'Best discount set'
                : `Try ${range.best.discountPct}% off`}
            </Button>
          ) : null
        }
      >
        {insight}
      </SectionHeading>

      <div ref={containerRef} className="relative">
        <svg
          ref={svgRef}
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Line chart of weekly net incremental profit from 0% to ${MAX_DISCOUNT}% off. ${insight}`}
          className={`block select-none ${isDragging ? 'cursor-grabbing' : 'cursor-ew-resize'}`}
          style={{ touchAction: 'pan-y' }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setIsDragging(true);
            onChangeDiscount(pctFromPointer(e));
          }}
          onPointerMove={(e) => {
            const pct = pctFromPointer(e);
            if (isDragging) onChangeDiscount(pct);
            else if (e.pointerType === 'mouse') setHoverPct(pct);
          }}
          onPointerUp={() => setIsDragging(false)}
          onPointerCancel={() => setIsDragging(false)}
          onPointerLeave={() => setHoverPct(null)}
        >
          <defs>
            <clipPath id="profit-above">
              <rect x={0} y={0} width={width} height={Math.max(0, y(0))} />
            </clipPath>
            <clipPath id="profit-below">
              <rect x={0} y={y(0)} width={width} height={Math.max(0, HEIGHT - y(0))} />
            </clipPath>
          </defs>

          {ticks.map((tick) => (
            <g key={tick}>
              {tick !== 0 && (
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  className="stroke-line"
                />
              )}
              <text
                x={MARGIN.left - 10}
                y={y(tick) + 4}
                textAnchor="end"
                className="fill-steel text-[13px] tabular-nums"
              >
                {formatAxisDollars(tick, Math.max(yMax, -yMin))}
              </text>
            </g>
          ))}

          <path d={area} className="fill-gain-wash" clipPath="url(#profit-above)" />
          <path d={area} className="fill-loss-wash" clipPath="url(#profit-below)" />

          {/* The line that matters: earning exactly what no promo would */}
          <line
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={y(0)}
            y2={y(0)}
            className="stroke-steel"
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          <text
            x={width - MARGIN.right}
            y={y(0) - 7}
            textAnchor="end"
            className="fill-steel text-[13px]"
            style={{ paintOrder: 'stroke', stroke: 'var(--color-page)', strokeWidth: 4 }}
          >
            {width < 560 ? 'No promo' : 'Same as no promo'}
          </text>

          <path
            d={line}
            fill="none"
            className="stroke-ink"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {[0, 10, 20, 30, 40].map((tick) => (
            <text
              key={tick}
              x={x(tick)}
              y={HEIGHT - MARGIN.bottom + 20}
              textAnchor="middle"
              className="fill-steel text-[13px] tabular-nums"
            >
              {tick}%
            </text>
          ))}
          <text
            x={MARGIN.left + plotWidth / 2}
            y={HEIGHT - 6}
            textAnchor="middle"
            className="fill-steel text-[13px]"
          >
            Discount off everyday price
          </text>

          {hovered && (
            <g pointerEvents="none">
              <line
                x1={x(hovered.discountPct)}
                x2={x(hovered.discountPct)}
                y1={MARGIN.top}
                y2={HEIGHT - MARGIN.bottom}
                className="stroke-steel"
              />
              <circle
                cx={x(hovered.discountPct)}
                cy={y(hovered.netIncrementalProfit)}
                r={4}
                className="fill-ink stroke-page"
                strokeWidth={2}
              />
            </g>
          )}

          {/* The promo being tested */}
          <g pointerEvents="none">
            <line
              x1={currentX}
              x2={currentX}
              y1={MARGIN.top - 6}
              y2={HEIGHT - MARGIN.bottom}
              className="stroke-ink"
              strokeWidth={1.5}
            />
            <rect
              x={currentX - 10}
              y={currentY - 14}
              width={20}
              height={28}
              rx={4}
              className="fill-tag stroke-tag-ink"
              strokeWidth={2}
            />
            <text
              x={currentX + (labelOnLeft ? -8 : 8)}
              y={MARGIN.top - 14}
              textAnchor={labelOnLeft ? 'end' : 'start'}
              className="fill-ink text-[15px] font-bold"
            >
              {discountPct}% off: {formatSignedCurrency(current.netIncrementalProfit)}
            </text>
          </g>
        </svg>

        {hovered && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 rounded bg-ink px-2 py-1 text-[13px] text-page whitespace-nowrap"
            style={{
              left: Math.min(width - 70, Math.max(70, x(hovered.discountPct))),
              top: Math.max(MARGIN.top, y(hovered.netIncrementalProfit) - 42),
            }}
          >
            <strong>{formatSignedCurrency(hovered.netIncrementalProfit)}</strong> at{' '}
            {hovered.discountPct}% off
          </div>
        )}
      </div>
    </section>
  );
}
