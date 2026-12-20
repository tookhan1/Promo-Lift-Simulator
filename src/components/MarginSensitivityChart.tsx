/**
 * ============================================================================
 * VISUAL COMPONENT: src/components/MarginSensitivityChart.tsx
 * ============================================================================
 * Excel / Python Analogy:
 *   - Think of this as an Excel What-If 1-Variable Data Table plotted as a
 *     Line Chart: X-axis = Promo Discount % (0%–40%), Y-axis = Gross Margin %.
 *   - A live sky-blue marker tracks the active Promo Discount % slider, and a
 *     dashed break-even line highlights where margin turns negative.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { type SKU } from '../data/skus.ts';
import {
  buildSkuSensitivityCurve,
  calculateSkuRow,
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../utils/promoMath.ts';

interface MarginSensitivityChartProps {
  /** All available SKUs so the analyst can inspect any SKU in the dropdown */
  skus: SKU[];
  /** Currently selected SKU ID (also updated when clicking a row in SkuTable) */
  selectedSkuId: string;
  onSelectSkuId: (skuId: string) => void;
  /** Live discount % from the global slider */
  activeDiscountPct: number;
}

export function MarginSensitivityChart({
  skus,
  selectedSkuId,
  onSelectSkuId,
  activeDiscountPct,
}: MarginSensitivityChartProps) {
  // Tracks hovered discount point for live inspection readout
  const [hoveredDiscount, setHoveredDiscount] = useState<number | null>(null);
  // Tracks whether the Price Elasticity info popover is pinned open or hovered
  const [infoPinned, setInfoPinned] = useState<boolean>(false);
  const [infoHovered, setInfoHovered] = useState<boolean>(false);
  const infoWrapperRef = useRef<HTMLDivElement | null>(null);
  const showInfo = infoPinned || infoHovered;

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
    () => skus.find((sku) => sku.id === selectedSkuId) ?? skus[0],
    [skus, selectedSkuId]
  );

  // Compute curve points (0%, 2%, 4%, ... 40%) and exact live slider point
  const curve = useMemo(
    () => buildSkuSensitivityCurve(activeSku, 2, 40),
    [activeSku]
  );
  const currentRow = useMemo(
    () => calculateSkuRow(activeSku, activeDiscountPct),
    [activeSku, activeDiscountPct]
  );

  // Exact discount % where Promo Price equals Unit Cost (0% unit margin)
  const breakEvenDiscountPct =
    activeSku.basePrice > 0
      ? ((activeSku.basePrice - activeSku.unitCost) / activeSku.basePrice) * 100
      : 0;

  // Dynamic Y-axis bounds padded cleanly around min/max margin %
  const margins = curve.map((p) => p.marginPct);
  const rawMin = Math.min(...margins, 0);
  const rawMax = Math.max(...margins, 40);
  const yMin = Math.floor(Math.min(rawMin, 0) / 10) * 10;
  const yMax = Math.ceil((rawMax + 5) / 10) * 10;
  const ySpan = Math.max(yMax - yMin, 10);

  // SVG layout coordinates (scales cleanly to any container width)
  const svgWidth = 960;
  const svgHeight = 250;
  const margin = { top: 24, right: 28, bottom: 40, left: 58 };
  const plotWidth = svgWidth - margin.left - margin.right;
  const plotHeight = svgHeight - margin.top - margin.bottom;

  const xForDiscount = (pct: number) => margin.left + (pct / 40) * plotWidth;
  const yForMargin = (pct: number) =>
    margin.top + plotHeight - ((pct - yMin) / ySpan) * plotHeight;

  // SVG polyline path for the margin sensitivity curve
  const linePath = curve
    .map((pt, idx) => {
      const cmd = idx === 0 ? 'M' : 'L';
      return `${cmd}${xForDiscount(pt.discountPct).toFixed(1)},${yForMargin(pt.marginPct).toFixed(1)}`;
    })
    .join(' ');

  // Soft translucent area under curve down to the bottom of the plot or 0% line
  const zeroY = yForMargin(0);
  const areaPath = `${linePath} L${xForDiscount(40).toFixed(1)},${zeroY.toFixed(1)} L${xForDiscount(0).toFixed(1)},${zeroY.toFixed(1)} Z`;

  // Generate clean 10%-20% interval ticks for Y-axis
  const yStep = ySpan > 80 ? 25 : ySpan > 50 ? 20 : 10;
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax; v += yStep) {
    yTicks.push(v);
  }
  const xTicks = [0, 10, 20, 30, 40];

  const activeX = xForDiscount(activeDiscountPct);
  const activeY = yForMargin(currentRow.promoMarginPctBeforeSpend);

  const inspectedPoint =
    hoveredDiscount !== null
      ? curve.find((p) => p.discountPct === hoveredDiscount) ?? null
      : null;

  return (
    <section
      id="elasticity-chart"
      aria-label="SKU price elasticity chart"
      className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
    >
      {/* Header row with title + Price Elasticity info (i) popover + SKU selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight text-slate-100">
              Price Elasticity &amp; Margin Curve (0%–40% Discount)
            </h2>

            {/* Interactive circle "i" info icon (works on hover, focus, and click) */}
            <div
              ref={infoWrapperRef}
              className="relative inline-flex items-center"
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
                className={`p-1 rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  showInfo
                    ? 'text-sky-300 bg-sky-500/15'
                    : 'text-slate-400 hover:text-sky-300 hover:bg-slate-800'
                }`}
              >
                <Info className="w-4 h-4" aria-hidden="true" />
              </button>

              {showInfo && (
                <div
                  role="tooltip"
                  className="absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 top-full mt-2 z-30 w-80 sm:w-96 rounded-xl border border-slate-700 bg-slate-950 p-4 shadow-2xl text-xs text-slate-300 space-y-2.5 leading-relaxed"
                >
                  <div className="font-semibold text-slate-100">
                    How Price Elasticity Works
                  </div>
                  <p>
                    <strong>Price elasticity</strong> measures how strongly weekly unit
                    sales respond when you lower shelf price. In this simulator, the SKU&apos;s{' '}
                    <span className="font-mono text-sky-300">Lift Multiplier</span> acts
                    as a positive elasticity factor (the absolute value of{' '}
                    <span className="font-mono">%ΔQty ÷ %ΔPrice</span>).
                  </p>
                  <div className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-[11px] text-sky-300 space-y-1">
                    <div>Lift % = Discount % × Elasticity</div>
                    <div>Promo Units = Base × (1 + Lift %)</div>
                  </div>
                  <p>
                    <strong>Example:</strong> A <span className="font-mono">15%</span>{' '}
                    discount with <span className="font-mono">3.6x</span> elasticity gives{' '}
                    <span className="font-mono text-emerald-400">+54%</span> unit lift (1.54×
                    baseline units).
                  </p>
                  <p className="text-slate-400">
                    <strong>How to apply it:</strong> Use <span className="font-mono">1.0–2.0</span>{' '}
                    for everyday staples and <span className="font-mono">3.0–4.5</span>{' '}
                    for snacks/beverages. Watch the curve to find the deepest discount
                    that stays well above the dashed 0% break-even line.
                  </p>
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-400 mt-1">
            Gross margin % impact before portfolio trade spend. Click any row in the SKU
            table below or choose a SKU here to inspect its elasticity curve.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <label htmlFor="elasticity-sku-select" className="sr-only">
            Select SKU for price elasticity chart
          </label>
          <select
            id="elasticity-sku-select"
            value={activeSku.id}
            onChange={(e) => onSelectSkuId(e.target.value)}
            className="h-9 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-medium text-slate-100 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 cursor-pointer max-w-full"
          >
            {skus.map((sku) => (
              <option key={sku.id} value={sku.id}>
                {sku.name} · {sku.retailer}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Selected SKU quiet metadata strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 mb-3 font-mono tabular-nums">
        <span className="text-slate-200 font-sans font-medium">{activeSku.id}</span>
        <span>Base {formatCurrency(activeSku.basePrice, true)}</span>
        <span className="text-slate-600">·</span>
        <span>Cost {formatCurrency(activeSku.unitCost, true)}</span>
        <span className="text-slate-600">·</span>
        <span>Elasticity {activeSku.liftMultiplier.toFixed(1)}x</span>
        <span className="text-slate-600">·</span>
        <span>
          Break-even disc{' '}
          <span className="text-amber-400">
            {breakEvenDiscountPct.toFixed(1)}%
          </span>
        </span>
      </div>

      {/* Responsive SVG chart */}
      <div className="relative overflow-hidden">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto overflow-visible select-none"
          role="img"
          aria-label={`Line chart showing gross margin percentage from 0% to 40% discount for ${activeSku.name}`}
          onMouseLeave={() => setHoveredDiscount(null)}
        >
          {/* Horizontal gridlines & Y-axis labels */}
          {yTicks.map((tick) => {
            const y = yForMargin(tick);
            const isZero = tick === 0;
            return (
              <g key={tick}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={margin.left + plotWidth}
                  y2={y}
                  stroke={isZero ? '#64748b' : '#1e293b'}
                  strokeWidth={isZero ? 1.25 : 1}
                  strokeDasharray={isZero ? '4 4' : undefined}
                />
                <text
                  x={margin.left - 12}
                  y={y + 4}
                  textAnchor="end"
                  className={`text-[11px] font-mono tabular-nums ${
                    isZero ? 'fill-slate-300' : 'fill-slate-400'
                  }`}
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* X-axis discount ticks */}
          {xTicks.map((tick) => {
            const x = xForDiscount(tick);
            return (
              <text
                key={tick}
                x={x}
                y={margin.top + plotHeight + 24}
                textAnchor="middle"
                className="fill-slate-400 text-[11px] font-mono tabular-nums"
              >
                {tick}%
              </text>
            );
          })}

          {/* Translucent fill between curve and 0% line */}
          <path d={areaPath} fill="rgba(56, 189, 248, 0.08)" />

          {/* Main Margin % sensitivity curve */}
          <path
            d={linePath}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Vertical marker for the active global Promo Discount % slider */}
          <line
            x1={activeX}
            y1={margin.top}
            x2={activeX}
            y2={margin.top + plotHeight}
            stroke="#38bdf8"
            strokeWidth={1}
            strokeDasharray="3 3"
            opacity={0.7}
          />

          {/* Active slider point highlight */}
          <circle
            cx={activeX}
            cy={activeY}
            r={6}
            fill={currentRow.promoMarginPctBeforeSpend < 0 ? '#fb7185' : '#38bdf8'}
            stroke="#0f172a"
            strokeWidth={2}
          />
          <text
            x={activeDiscountPct > 33 ? activeX - 10 : activeX + 10}
            y={Math.max(margin.top + 12, activeY - 10)}
            textAnchor={activeDiscountPct > 33 ? 'end' : 'start'}
            className={`text-[11px] font-mono font-semibold tabular-nums ${
              currentRow.promoMarginPctBeforeSpend < 0
                ? 'fill-rose-400'
                : 'fill-sky-300'
            }`}
          >
            {activeDiscountPct}% → {formatPercent(currentRow.promoMarginPctBeforeSpend)}
          </text>

          {/* Optional hover indicator dot */}
          {inspectedPoint && (
            <circle
              cx={xForDiscount(inspectedPoint.discountPct)}
              cy={yForMargin(inspectedPoint.marginPct)}
              r={4.5}
              fill="#f8fafc"
              stroke="#0f172a"
              strokeWidth={1.5}
              pointerEvents="none"
            />
          )}

          {/* Invisible vertical hover slices for smooth mouse inspection */}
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
                className="cursor-crosshair"
              />
            );
          })}
        </svg>
      </div>

      {/* Live readout bar (shows hovered point or active slider point) */}
      <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
        {inspectedPoint ? (
          <>
            <span className="font-medium text-slate-200">
              Preview at {inspectedPoint.discountPct}% discount
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-slate-300">
              <span>Price {formatCurrency(inspectedPoint.promoPrice, true)}</span>
              <span>Units {formatInteger(inspectedPoint.promoUnits)}</span>
              <span>GP {formatCurrency(inspectedPoint.grossProfit)}</span>
              <span
                className={
                  inspectedPoint.marginPct < 0 ? 'text-rose-400' : 'text-sky-300'
                }
              >
                Margin {formatPercent(inspectedPoint.marginPct)}
              </span>
            </div>
          </>
        ) : (
          <>
            <span className="text-slate-400">
              Current slider at {activeDiscountPct}% discount · Hover curve to compare
              other discount depths.
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-slate-300">
              <span>Price {formatCurrency(currentRow.promoPrice, true)}</span>
              <span>Units {formatInteger(currentRow.promoUnits)}</span>
              <span>GP {formatCurrency(currentRow.promoGrossProfitBeforeSpend)}</span>
              <span
                className={
                  currentRow.promoMarginPctBeforeSpend < 0
                    ? 'text-rose-400'
                    : 'text-sky-300'
                }
              >
                Margin {formatPercent(currentRow.promoMarginPctBeforeSpend)}
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
