/**
 * ============================================================================
 * VISUAL COMPONENT: src/components/MarginSensitivityChart.tsx
 * ============================================================================
 * Excel / Python Analogy:
 *   - Think of this as an Excel What-If 1-Variable Data Table plotted as a
 *     Line Chart: X-axis = Promo Discount % (0%–40%), Y-axis = Gross Margin %.
 *   - The yellow marker is the discount being tested. The dashed upright line is
 *     where this SKU starts earning less than it would with no promo.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { skuRowKey, type SKU } from '../data/skus.ts';
import {
  buildSkuSensitivityCurve,
  calculateSkuRow,
  formatCurrency,
  formatInteger,
  formatPercent,
  getDiscountThresholds,
} from '../utils/promoMath.ts';
import { getNiceTicks } from '../utils/chartScale.ts';
import { useElementWidth } from '../hooks/useElementWidth.ts';
import { SectionHeading } from './ui.tsx';

interface MarginSensitivityChartProps {
  /** SKUs in the current retailer view, offered in the dropdown */
  skus: SKU[];
  /** Currently selected row key, SKU + retailer (also updated when clicking a row in SkuTable) */
  selectedSkuKey: string;
  onSelectSkuKey: (skuId: string) => void;
  /** Live discount % from the global slider */
  activeDiscountPct: number;
}

export function MarginSensitivityChart({
  skus,
  selectedSkuKey,
  onSelectSkuKey,
  activeDiscountPct,
}: MarginSensitivityChartProps) {
  const [containerRef, svgWidth] = useElementWidth<HTMLDivElement>();
  // Tracks hovered and click-pinned discount points for live inspection
  const [hoveredDiscount, setHoveredDiscount] = useState<number | null>(null);
  const [pinnedDiscount, setPinnedDiscount] = useState<number | null>(null);
  // Tracks whether the Price Elasticity info popover is pinned open or hovered
  const [infoPinned, setInfoPinned] = useState<boolean>(false);
  const [infoHovered, setInfoHovered] = useState<boolean>(false);
  const infoWrapperRef = useRef<HTMLDivElement | null>(null);
  const showInfo = infoPinned || infoHovered;

  // Clear pinned curve point when switching to a different SKU
  useEffect(() => {
    setPinnedDiscount(null);
  }, [selectedSkuKey]);

  // Close pinned info popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!infoPinned) return;
    const handleOutside = (e: MouseEvent) => {
      if (infoWrapperRef.current && !infoWrapperRef.current.contains(e.target as Node)) {
        setInfoPinned(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInfoPinned(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [infoPinned]);

  const activeSku = useMemo(
    () => skus.find((sku) => skuRowKey(sku) === selectedSkuKey) ?? skus[0],
    [skus, selectedSkuKey],
  );

  // Compute curve points (0%, 2%, 4%, ... 40%) and exact live slider point
  const curve = useMemo(() => buildSkuSensitivityCurve(activeSku, 2, 40), [activeSku]);
  const currentRow = useMemo(
    () => calculateSkuRow(activeSku, activeDiscountPct),
    [activeSku, activeDiscountPct],
  );

  const { zeroMarginDiscountPct, breakEvenDiscountPct } = getDiscountThresholds(activeSku);

  // SVG layout, drawn at the real width so labels never shrink
  const yTicks = getNiceTicks(
    Math.min(...curve.map((p) => p.marginPct)),
    Math.max(...curve.map((p) => p.marginPct)),
    4,
  );
  const yMin = yTicks[0];
  const yMax = yTicks[yTicks.length - 1];
  const svgHeight = 280;
  const margin = { top: 34, right: 16, bottom: 46, left: 64 };
  const plotWidth = svgWidth - margin.left - margin.right;
  const plotHeight = svgHeight - margin.top - margin.bottom;
  const plotBottom = margin.top + plotHeight;

  const xForDiscount = (pct: number) => margin.left + (pct / 40) * plotWidth;
  const yForMargin = (pct: number) => margin.top + ((yMax - pct) / (yMax - yMin)) * plotHeight;

  const linePath = curve
    .map(
      (pt, idx) =>
        `${idx === 0 ? 'M' : 'L'}${xForDiscount(pt.discountPct).toFixed(1)},${yForMargin(pt.marginPct).toFixed(1)}`,
    )
    .join(' ');

  const activeX = xForDiscount(activeDiscountPct);
  const activeY = yForMargin(currentRow.promoMarginPctBeforeSpend);
  const breakEvenX =
    breakEvenDiscountPct !== null && breakEvenDiscountPct < 40
      ? xForDiscount(breakEvenDiscountPct)
      : null;

  const hoveredPoint =
    hoveredDiscount !== null
      ? (curve.find((p) => p.discountPct === hoveredDiscount) ?? null)
      : null;
  const pinnedPoint =
    pinnedDiscount !== null ? (curve.find((p) => p.discountPct === pinnedDiscount) ?? null) : null;
  // Hover previews live; leaving the chart snaps back to the pinned point (if any)
  const inspectedPoint = hoveredPoint ?? pinnedPoint;
  const isShowingPinned = hoveredPoint === null && pinnedPoint !== null;

  const shown = inspectedPoint ?? {
    discountPct: activeDiscountPct,
    promoPrice: currentRow.promoPrice,
    promoUnits: currentRow.promoUnits,
    grossProfit: currentRow.promoGrossProfitBeforeSpend,
    marginPct: currentRow.promoMarginPctBeforeSpend,
  };

  return (
    <section id="elasticity-chart" aria-labelledby="elasticity-title">
      <SectionHeading
        title={
          <span className="flex items-center gap-2">
            <span id="elasticity-title">Price elasticity &amp; margin for one SKU</span>

            {/* Interactive circle "i" info icon (works on hover, focus, and click) */}
            <div
              ref={infoWrapperRef}
              className="relative inline-flex items-center text-[15px] font-normal leading-normal"
              onMouseEnter={() => setInfoHovered(true)}
              onMouseLeave={() => setInfoHovered(false)}
            >
              <button
                type="button"
                onClick={() => setInfoPinned((prev) => !prev)}
                onFocus={() => setInfoHovered(true)}
                onBlur={() => setInfoHovered(false)}
                aria-label="What is price elasticity?"
                aria-expanded={showInfo}
                className={`rounded-full p-1.5 transition-colors cursor-pointer ${
                  showInfo ? 'bg-rail text-ink' : 'text-steel hover:bg-rail hover:text-ink'
                }`}
              >
                <Info className="w-4 h-4" aria-hidden="true" />
              </button>

              {showInfo && (
                <div
                  role="tooltip"
                  className="absolute right-0 top-full z-20 mt-2 w-[min(24rem,calc(100vw-2.5rem))] space-y-2.5 rounded-md border-2 border-ink bg-field p-4 text-sm leading-snug sm:left-0 sm:right-auto"
                >
                  <div className="font-bold">How price elasticity works</div>
                  <p>
                    <strong>Price elasticity</strong> measures how strongly weekly unit sales
                    respond when you lower shelf price. In this simulator, the SKU&apos;s{' '}
                    <strong>lift multiplier</strong> acts as a positive elasticity factor (the
                    absolute value of <span>%ΔQty ÷ %ΔPrice</span>).
                  </p>
                  <div className="space-y-1 rounded bg-rail px-3 py-2 font-medium">
                    <div>Lift % = Discount % × Elasticity</div>
                    <div>Promo Units = Base × (1 + Lift %)</div>
                  </div>
                  <p>
                    <strong>Example:</strong> A <span>15%</span> discount with <span>3.6x</span>{' '}
                    elasticity gives <span>+54%</span> unit lift (1.54× baseline units).
                  </p>
                  <p>
                    <strong>How to apply it:</strong> Use <span>1.0–2.0</span> for everyday staples
                    and <span>3.0–4.5</span> for snacks/beverages.
                  </p>
                  <p>
                    <strong>Break-even vs no promo</strong> is the deepest discount that still earns
                    as much gross profit as running no promo, before fixed trade spend:{' '}
                    <span>Margin % − 1 ÷ Elasticity</span>. It comes well before the zero-margin
                    point, where price only covers unit cost.
                  </p>
                </div>
              )}
            </div>
          </span>
        }
        aside={
          <div className="w-full sm:w-auto">
            <label htmlFor="elasticity-sku-select" className="sr-only">
              Select SKU for price elasticity chart
            </label>
            <select
              id="elasticity-sku-select"
              value={skuRowKey(activeSku)}
              onChange={(e) => onSelectSkuKey(e.target.value)}
              className="h-10 w-full rounded-md border border-steel/60 bg-field px-3 text-sm font-medium cursor-pointer sm:max-w-80"
            >
              {skus.map((sku) => (
                <option key={skuRowKey(sku)} value={skuRowKey(sku)}>
                  {sku.name}, {sku.retailer}
                </option>
              ))}
            </select>
          </div>
        }
      >
        {breakEvenDiscountPct === null
          ? 'Any discount on this SKU earns less than no promo.'
          : `This SKU beats no promo up to ${breakEvenDiscountPct.toFixed(1)}% off, before trade spend.`}{' '}
        Its price only covers unit cost at {zeroMarginDiscountPct.toFixed(1)}% off.
      </SectionHeading>

      {/* Live readout: hovered or pinned point, otherwise the discount being tested */}
      <dl className="mb-2 flex flex-wrap items-baseline gap-x-7 gap-y-1 text-[15px] tabular-nums">
        {(
          [
            ['Discount', `${shown.discountPct}%`],
            ['Price', formatCurrency(shown.promoPrice, true)],
            ['Units', formatInteger(shown.promoUnits)],
            ['Gross profit', formatCurrency(shown.grossProfit)],
            ['Margin', formatPercent(shown.marginPct)],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <dt className="text-steel">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
        {pinnedPoint !== null && (
          <button
            type="button"
            onClick={() => setPinnedDiscount(null)}
            className="text-sm font-medium underline underline-offset-2 cursor-pointer"
          >
            Unpin {pinnedPoint.discountPct}%
          </button>
        )}
      </dl>

      {/* Hover to preview a point, click to pin it */}
      <div ref={containerRef}>
        <svg
          width={svgWidth}
          height={svgHeight}
          className="block select-none"
          role="img"
          aria-label={`Line chart of gross margin from 0% to 40% discount for ${activeSku.name}. Margin at ${activeDiscountPct}% off is ${formatPercent(currentRow.promoMarginPctBeforeSpend)}.`}
          onMouseLeave={() => setHoveredDiscount(null)}
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={margin.left}
                x2={margin.left + plotWidth}
                y1={yForMargin(tick)}
                y2={yForMargin(tick)}
                className={tick === 0 ? 'stroke-steel' : 'stroke-line'}
              />
              <text
                x={margin.left - 10}
                y={yForMargin(tick) + 4}
                textAnchor="end"
                className="fill-steel text-[13px] tabular-nums"
              >
                {tick}%
              </text>
            </g>
          ))}

          {[0, 10, 20, 30, 40].map((tick) => (
            <text
              key={tick}
              x={xForDiscount(tick)}
              y={plotBottom + 20}
              textAnchor="middle"
              className="fill-steel text-[13px] tabular-nums"
            >
              {tick}%
            </text>
          ))}
          <text
            x={margin.left + plotWidth / 2}
            y={svgHeight - 6}
            textAnchor="middle"
            className="fill-steel text-[13px]"
          >
            Discount off everyday price
          </text>

          {/* Past this line the SKU earns less than no promo, even though margin is positive */}
          {breakEvenX !== null && (
            <g>
              <rect
                x={breakEvenX}
                y={margin.top}
                width={margin.left + plotWidth - breakEvenX}
                height={plotHeight}
                className="fill-loss-wash"
              />
              <line
                x1={breakEvenX}
                x2={breakEvenX}
                y1={margin.top}
                y2={plotBottom}
                className="stroke-steel"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              <text
                x={breakEvenX + ((breakEvenDiscountPct ?? 0) > 20 ? -7 : 7)}
                y={plotBottom - 10}
                textAnchor={(breakEvenDiscountPct ?? 0) > 20 ? 'end' : 'start'}
                className="fill-steel text-[13px]"
                style={{ paintOrder: 'stroke', stroke: 'var(--color-page)', strokeWidth: 4 }}
              >
                Break-even {breakEvenDiscountPct?.toFixed(1)}%
              </text>
            </g>
          )}

          <path
            d={linePath}
            fill="none"
            className="stroke-ink"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Discount being tested: same yellow marker as the sliders */}
          <line
            x1={activeX}
            x2={activeX}
            y1={margin.top - 6}
            y2={plotBottom}
            className="stroke-ink"
            strokeWidth={1.5}
          />
          <circle
            cx={activeX}
            cy={activeY}
            r={7}
            className="fill-tag stroke-tag-ink"
            strokeWidth={2}
          />
          <text
            x={activeX + (activeDiscountPct > 26 ? -8 : 8)}
            y={margin.top - 14}
            textAnchor={activeDiscountPct > 26 ? 'end' : 'start'}
            className="fill-ink text-[15px] font-bold"
          >
            {activeDiscountPct}% off: {formatPercent(currentRow.promoMarginPctBeforeSpend)} margin
          </text>

          {inspectedPoint && (
            <g pointerEvents="none">
              <line
                x1={xForDiscount(inspectedPoint.discountPct)}
                x2={xForDiscount(inspectedPoint.discountPct)}
                y1={margin.top}
                y2={plotBottom}
                className="stroke-steel"
                strokeWidth={isShowingPinned ? 1.5 : 1}
              />
              <circle
                cx={xForDiscount(inspectedPoint.discountPct)}
                cy={yForMargin(inspectedPoint.marginPct)}
                r={isShowingPinned ? 6 : 4.5}
                className="fill-ink stroke-page"
                strokeWidth={2}
              />
            </g>
          )}

          {/* Invisible vertical slices: hover to preview, click to pin or unpin */}
          {curve.map((pt) => {
            const sliceWidth = plotWidth / Math.max(curve.length - 1, 1);
            return (
              <rect
                key={pt.discountPct}
                x={xForDiscount(pt.discountPct) - sliceWidth / 2}
                y={margin.top}
                width={sliceWidth}
                height={plotHeight}
                fill="transparent"
                onMouseEnter={() => setHoveredDiscount(pt.discountPct)}
                onClick={() =>
                  setPinnedDiscount((prev) => (prev === pt.discountPct ? null : pt.discountPct))
                }
                className="cursor-pointer"
              />
            );
          })}
        </svg>
      </div>
    </section>
  );
}
