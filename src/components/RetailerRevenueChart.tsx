/**
 * ============================================================================
 * VISUAL COMPONENT: src/components/RetailerRevenueChart.tsx
 * ============================================================================
 * Excel / Power BI Analogy:
 *   - Think of this as a Clustered Column Chart in Excel or Power BI.
 *   - Instead of installing a heavy charting library, we render a crisp,
 *     responsive SVG chart directly from our grouped data array.
 *   - Clicking any retailer's bar group cross-filters the whole dashboard
 *     (just like clicking a bar in Power BI!).
 */

import { useState } from 'react';
import { type Retailer } from '../data/skus.ts';
import {
  formatCurrency,
  formatSignedCurrency,
  formatSignedInteger,
  formatSignedPercent,
  type RetailerComparison,
} from '../utils/promoMath.ts';

interface RetailerRevenueChartProps {
  /** Grouped data: one entry per retailer (Walmart, Target, Kroger) */
  data: RetailerComparison[];
  /** Currently active retailer slicer ('All' or a specific retailer) */
  selectedRetailer: 'All' | Retailer;
  /** Callback when the user clicks a retailer bar group to cross-filter */
  onSelectRetailer: (retailer: 'All' | Retailer) => void;
}

/** Rounds the chart Y-axis ceiling up to a clean dollar increment ($10k, $20k...) */
function getNiceAxisMax(rawMax: number): number {
  if (rawMax <= 0) return 10000;
  const step = rawMax > 50000 ? 15000 : 10000;
  return Math.ceil((rawMax * 1.12) / step) * step;
}

export function RetailerRevenueChart({
  data,
  selectedRetailer,
  onSelectRetailer,
}: RetailerRevenueChartProps) {
  // Local UI-only state: tracks which bar group the mouse is hovering over
  const [hoveredRetailer, setHoveredRetailer] = useState<Retailer | null>(null);

  // SVG internal coordinate system (scales smoothly inside any container width)
  const svgWidth = 640;
  const svgHeight = 290;
  const margin = { top: 28, right: 20, bottom: 44, left: 62 };
  const plotWidth = svgWidth - margin.left - margin.right;
  const plotHeight = svgHeight - margin.top - margin.bottom;

  const rawMax = Math.max(
    ...data.flatMap((d) => [d.baselineRevenue, d.promoRevenue]),
    1000
  );
  const yMax = getNiceAxisMax(rawMax);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(yMax * ratio));

  const groupWidth = plotWidth / Math.max(data.length, 1);
  const barWidth = Math.min(48, groupWidth * 0.26);
  const barGap = 10;

  const activeHover = hoveredRetailer
    ? data.find((d) => d.retailer === hoveredRetailer) ?? null
    : null;

  const handleGroupClick = (retailer: Retailer) => {
    // Clicking the already-selected retailer clears the filter back to 'All'
    onSelectRetailer(selectedRetailer === retailer ? 'All' : retailer);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col h-full">
      {/* Header row with title + clean legend */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            Baseline vs. Promo Revenue by Retailer
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Weekly gross revenue in USD. Click any retailer group to filter the KPIs and table.
          </p>
        </div>

        {/* Simple unboxed legend */}
        <div className="flex items-center gap-4 text-xs text-slate-300 shrink-0">
          <span className="flex items-center gap-2 whitespace-nowrap">
            <span className="inline-block w-3 h-3 rounded-xs bg-slate-600" aria-hidden="true" />
            Baseline
          </span>
          <span className="flex items-center gap-2 whitespace-nowrap">
            <span className="inline-block w-3 h-3 rounded-xs bg-sky-400" aria-hidden="true" />
            Promo
          </span>
        </div>
      </div>

      {/* Responsive SVG chart canvas */}
      <div className="relative flex-1 min-h-[240px] flex items-center">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto overflow-visible select-none"
          role="img"
          aria-label="Grouped bar chart comparing Baseline Revenue and Promo Revenue for Walmart, Target, and Kroger"
        >
          {/* Horizontal gridlines and Y-axis dollar labels */}
          {yTicks.map((tick) => {
            const y = margin.top + plotHeight - (tick / yMax) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={margin.left + plotWidth}
                  y2={y}
                  stroke={tick === 0 ? '#334155' : '#1e293b'}
                  strokeWidth={1}
                />
                <text
                  x={margin.left - 12}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px] font-mono tabular-nums"
                >
                  {tick === 0 ? '$0' : `$${Math.round(tick / 1000)}k`}
                </text>
              </g>
            );
          })}

          {/* Retailer grouped bars */}
          {data.map((item, idx) => {
            const groupCenterX = margin.left + idx * groupWidth + groupWidth / 2;
            const baselineX = groupCenterX - barGap / 2 - barWidth;
            const promoX = groupCenterX + barGap / 2;

            const baseHeight = Math.max(0, (item.baselineRevenue / yMax) * plotHeight);
            const promoHeight = Math.max(0, (item.promoRevenue / yMax) * plotHeight);
            const baseY = margin.top + plotHeight - baseHeight;
            const promoY = margin.top + plotHeight - promoHeight;

            const isFilteredOut =
              selectedRetailer !== 'All' && selectedRetailer !== item.retailer;
            const isHovered = hoveredRetailer === item.retailer;
            const liftPct =
              item.baselineRevenue > 0
                ? ((item.promoRevenue - item.baselineRevenue) / item.baselineRevenue) * 100
                : 0;

            return (
              <g
                key={item.retailer}
                onClick={() => handleGroupClick(item.retailer)}
                onMouseEnter={() => setHoveredRetailer(item.retailer)}
                onMouseLeave={() => setHoveredRetailer(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleGroupClick(item.retailer);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`${item.retailer}: Baseline ${formatCurrency(item.baselineRevenue)}, Promo ${formatCurrency(item.promoRevenue)}. Click to filter.`}
                className="cursor-pointer outline-none focus-visible:opacity-100"
                style={{
                  opacity: isFilteredOut ? 0.35 : 1,
                  transition: 'opacity 180ms ease',
                }}
              >
                {/* Invisible wider hit zone so hovering and clicking feels effortless */}
                <rect
                  x={margin.left + idx * groupWidth + 8}
                  y={margin.top}
                  width={groupWidth - 16}
                  height={plotHeight + 36}
                  rx={8}
                  fill={isHovered ? 'rgba(56, 189, 248, 0.06)' : 'transparent'}
                />

                {/* Baseline revenue bar */}
                <rect
                  x={baselineX}
                  y={baseY}
                  width={barWidth}
                  height={baseHeight}
                  rx={4}
                  fill={isHovered ? '#64748b' : '#475569'}
                  style={{ transition: 'height 180ms ease, y 180ms ease, fill 150ms ease' }}
                />

                {/* Promo revenue bar */}
                <rect
                  x={promoX}
                  y={promoY}
                  width={barWidth}
                  height={promoHeight}
                  rx={4}
                  fill={
                    item.revenueLift < 0
                      ? '#fb7185' // rose-400 when deep discounting shrinks revenue
                      : isHovered
                        ? '#7dd3fc' // sky-300 highlight
                        : '#38bdf8' // sky-400 default
                  }
                  style={{ transition: 'height 180ms ease, y 180ms ease, fill 150ms ease' }}
                />

                {/* Compact lift label directly above promo bar */}
                <text
                  x={promoX + barWidth / 2}
                  y={Math.min(promoY, baseY) - 8}
                  textAnchor="middle"
                  className={`text-[11px] font-mono font-medium tabular-nums ${
                    item.revenueLift >= 0 ? 'fill-emerald-400' : 'fill-rose-400'
                  }`}
                >
                  {formatSignedPercent(liftPct, 1)}
                </text>

                {/* X-axis retailer label */}
                <text
                  x={groupCenterX}
                  y={margin.top + plotHeight + 22}
                  textAnchor="middle"
                  className={`text-[13px] font-medium ${
                    selectedRetailer === item.retailer
                      ? 'fill-sky-300'
                      : 'fill-slate-200'
                  }`}
                >
                  {item.retailer}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live readout bar (avoids flickering floating tooltip clipping on narrow screens) */}
      <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
        {activeHover ? (
          <>
            <span className="font-medium text-slate-200">
              {activeHover.retailer}
              <span className="text-slate-500 mx-2">·</span>
              <span className="text-slate-400 font-normal">
                {activeHover.skuCount} SKUs
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-slate-300">
              <span>Base {formatCurrency(activeHover.baselineRevenue)}</span>
              <span className="text-sky-300">
                Promo {formatCurrency(activeHover.promoRevenue)}
              </span>
              <span
                className={
                  activeHover.revenueLift >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {formatSignedCurrency(activeHover.revenueLift)} ({formatSignedInteger(activeHover.incrementalUnits)} u)
              </span>
            </div>
          </>
        ) : (
          <span className="text-slate-400">
            Hover a retailer group to inspect exact weekly revenue lift and incremental units.
            {selectedRetailer !== 'All' && (
              <>
                <span className="mx-2 text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => onSelectRetailer('All')}
                  className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                >
                  Show all retailers
                </button>
              </>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
