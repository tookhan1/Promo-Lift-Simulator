/**
 * ============================================================================
 * VISUAL COMPONENT: src/components/RetailerRevenueChart.tsx
 * ============================================================================
 * Excel / Power BI Analogy:
 *   - A clustered bar chart, turned sideways so retailer names stay readable
 *     with 3 retailers or 30, on a phone or a wide screen.
 *   - Clicking a retailer cross-filters the whole dashboard, like clicking a
 *     bar in Power BI.
 */

import { type Retailer } from '../data/skus.ts';
import {
  formatCurrency,
  formatSignedCurrency,
  formatSignedInteger,
  type RetailerComparison,
} from '../utils/promoMath.ts';
import { Button, SectionHeading } from './ui.tsx';

interface RetailerRevenueChartProps {
  /** Grouped data: one entry per retailer */
  data: RetailerComparison[];
  /** Currently active retailer slicer ('All' or a specific retailer) */
  selectedRetailer: 'All' | Retailer;
  /** Callback when the user clicks a retailer to cross-filter */
  onSelectRetailer: (retailer: 'All' | Retailer) => void;
}

/** One bar with its value written at the tip */
function Bar({ value, max, className }: { value: number; max: number; className: string }) {
  return (
    <div className="flex items-center gap-2">
      <div
        className={`h-4 rounded-r ${className}`}
        style={{ width: `calc((100% - 5rem) * ${max > 0 ? value / max : 0})` }}
      />
      <span className="text-sm leading-none tabular-nums">{formatCurrency(value)}</span>
    </div>
  );
}

export function RetailerRevenueChart({
  data,
  selectedRetailer,
  onSelectRetailer,
}: RetailerRevenueChartProps) {
  const max = Math.max(...data.flatMap((d) => [d.baselineRevenue, d.promoRevenue]), 0);

  return (
    <section id="retailer-chart" aria-labelledby="retailer-chart-title">
      <SectionHeading
        title={<span id="retailer-chart-title">Weekly revenue by retailer</span>}
        aside={
          selectedRetailer === 'All' ? (
            <div className="flex gap-5 text-sm">
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm bg-baseline" aria-hidden="true" />
                No promo
              </span>
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm bg-ink" aria-hidden="true" />
                Promo
              </span>
            </div>
          ) : (
            <Button onClick={() => onSelectRetailer('All')}>Show all retailers</Button>
          )
        }
      >
        Pick a retailer to see its results on their own.
      </SectionHeading>

      <div className="-mx-3">
        {data.map((item) => {
          const isSelected = selectedRetailer === item.retailer;
          const isDimmed = selectedRetailer !== 'All' && !isSelected;
          return (
            <button
              key={item.retailer}
              type="button"
              aria-pressed={isSelected}
              title={`${formatSignedInteger(item.incrementalUnits)} units across ${item.skuCount} ${item.skuCount === 1 ? 'SKU' : 'SKUs'}`}
              onClick={() => onSelectRetailer(isSelected ? 'All' : item.retailer)}
              className={`grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 rounded-md px-3 py-3 text-left transition-colors cursor-pointer sm:grid-cols-[9rem_minmax(0,1fr)_6rem] ${
                isSelected ? 'bg-tag-wash' : 'hover:bg-rail/70'
              } ${isDimmed ? 'opacity-65' : ''}`}
            >
              <span className="truncate font-semibold">{item.retailer}</span>
              <span className="order-last col-span-2 space-y-0.5 sm:order-none sm:col-span-1">
                <Bar value={item.baselineRevenue} max={max} className="bg-baseline" />
                <Bar value={item.promoRevenue} max={max} className="bg-ink" />
              </span>
              <span
                className={`text-right font-semibold tabular-nums ${
                  item.revenueLift >= 0 ? 'text-gain' : 'text-loss'
                }`}
              >
                {formatSignedCurrency(item.revenueLift)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
