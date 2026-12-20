/**
 * ============================================================================
 * VISUAL COMPONENT: src/components/SkuTable.tsx
 * ============================================================================
 * Excel / Python Analogy:
 *   - Equivalent to your formatted Excel data table with formula columns and
 *     a Totals row at the bottom (SUM for volume/revenue, weighted % for margin).
 *   - Clicking any column header sorts ascending/descending — just like Excel's
 *     column sort dropdown or `df.sort_values()`.
 */

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
  formatSignedInteger,
  type SkuSimulationRow,
} from '../utils/promoMath.ts';

type SortKey =
  | 'name'
  | 'retailer'
  | 'basePrice'
  | 'promoPrice'
  | 'unitCost'
  | 'baselineWeeklyUnits'
  | 'liftMultiplier'
  | 'promoUnits'
  | 'promoRevenue'
  | 'promoMarginPctBeforeSpend';

interface SkuTableProps {
  rows: SkuSimulationRow[];
  activeDiscountPct: number;
  selectedRetailerLabel: string;
}

export function SkuTable({
  rows,
  activeDiscountPct,
  selectedRetailerLabel,
}: SkuTableProps) {
  // Sorting state: defaults to Promo Revenue descending so biggest SKUs sit on top
  const [sortKey, setSortKey] = useState<SortKey>('promoRevenue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'retailer' ? 'asc' : 'desc');
    }
  };

  // Equivalent to df.sort_values(by=sortKey, ascending=(sortDir == 'asc'))
  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const valA = a[sortKey];
      const valB = b[sortKey];

      if (typeof valA === 'string' && typeof valB === 'string') {
        return sortDir === 'asc'
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }

      const numA = Number(valA);
      const numB = Number(valB);
      return sortDir === 'asc' ? numA - numB : numB - numA;
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  // Totals row calculations (before fixed trade spend, since trade spend is portfolio-level)
  const totals = useMemo(() => {
    const baseUnits = rows.reduce((s, r) => s + r.baselineWeeklyUnits, 0);
    const promoUnits = rows.reduce((s, r) => s + r.promoUnits, 0);
    const baseRev = rows.reduce((s, r) => s + r.baselineRevenue, 0);
    const promoRev = rows.reduce((s, r) => s + r.promoRevenue, 0);
    const promoGp = rows.reduce((s, r) => s + r.promoGrossProfitBeforeSpend, 0);
    const weightedMarginPct = promoRev > 0 ? (promoGp / promoRev) * 100 : 0;

    return {
      baseUnits,
      promoUnits,
      incrementalUnits: promoUnits - baseUnits,
      baseRev,
      promoRev,
      weightedMarginPct,
    };
  }, [rows]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
    );
  };

  const renderHeaderCell = (
    label: string,
    key: SortKey,
    align: 'left' | 'right' = 'right'
  ) => (
    <th
      scope="col"
      className={`py-3 px-4 text-xs font-medium text-slate-400 whitespace-nowrap ${
        align === 'right' ? 'text-right' : 'text-left'
      }`}
    >
      <button
        type="button"
        onClick={() => handleSort(key)}
        className={`inline-flex items-center gap-1.5 hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap ${
          align === 'right' ? 'flex-row-reverse' : ''
        }`}
      >
        <span>{label}</span>
        {renderSortIcon(key)}
      </button>
    </th>
  );

  return (
    <section
      id="sku-table"
      className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden"
    >
      {/* Section Header */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            SKU Breakdown ({rows.length} {rows.length === 1 ? 'SKU' : 'SKUs'})
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Showing {selectedRetailerLabel} at {activeDiscountPct}% simulated promo discount.
            Row margin % is gross margin before portfolio trade spend.
          </p>
        </div>
        <span className="text-xs text-slate-400 whitespace-nowrap">
          Click column headers to sort
        </span>
      </div>

      {/* Horizontal scroll wrapper keeps table clean on narrow screens */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-slate-950/60 border-b border-slate-800">
            <tr>
              {renderHeaderCell('SKU / Category', 'name', 'left')}
              {renderHeaderCell('Retailer', 'retailer', 'left')}
              {renderHeaderCell('Base Price', 'basePrice')}
              {renderHeaderCell('Promo Price', 'promoPrice')}
              {renderHeaderCell('Unit Cost', 'unitCost')}
              {renderHeaderCell('Base Units', 'baselineWeeklyUnits')}
              {renderHeaderCell('Lift Mult', 'liftMultiplier')}
              {renderHeaderCell('Promo Units', 'promoUnits')}
              {renderHeaderCell('Promo Rev', 'promoRevenue')}
              {renderHeaderCell('Margin %', 'promoMarginPctBeforeSpend')}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-800/70">
            {sortedRows.map((row) => {
              const isMarginNegative = row.promoMarginPctBeforeSpend < 0;
              return (
                <tr
                  key={row.id}
                  className="hover:bg-slate-800/40 transition-colors"
                >
                  {/* SKU name + quiet unboxed metadata (Zero-Pill rule) */}
                  <td className="py-3 px-4 text-left whitespace-nowrap">
                    <div className="font-medium text-slate-100">{row.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {row.id}
                      <span className="mx-1.5 text-slate-600">·</span>
                      {row.category}
                      <span className="mx-1.5 text-slate-600">·</span>
                      Plan disc {row.promoDiscountPct}%
                    </div>
                  </td>

                  <td className="py-3 px-4 text-left text-slate-300 whitespace-nowrap">
                    {row.retailer}
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {formatCurrency(row.basePrice, true)}
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-300 whitespace-nowrap">
                    {formatCurrency(row.promoPrice, true)}
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {formatCurrency(row.unitCost, true)}
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {formatInteger(row.baselineWeeklyUnits)}
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {row.liftMultiplier.toFixed(1)}x
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="text-slate-100">{formatInteger(row.promoUnits)}</div>
                    <div className="text-[11px] text-emerald-400">
                      {formatSignedInteger(row.incrementalUnits)}
                    </div>
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="text-slate-100">{formatCurrency(row.promoRevenue)}</div>
                    <div className="text-[11px] text-slate-400">
                      Base {formatCurrency(row.baselineRevenue)}
                    </div>
                  </td>

                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                      isMarginNegative ? 'text-rose-400' : 'text-slate-100'
                    }`}
                  >
                    {formatPercent(row.promoMarginPctBeforeSpend)}
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Summary totals row (like an Excel Total Row) */}
          <tfoot className="bg-slate-950/70 border-t border-slate-700">
            <tr className="font-medium">
              <td className="py-3 px-4 text-left text-slate-200 whitespace-nowrap">
                Total / Weighted Avg
              </td>
              <td className="py-3 px-4 text-left text-slate-400 text-xs whitespace-nowrap">
                {selectedRetailerLabel}
              </td>
              <td colSpan={3} className="py-3 px-4 text-right text-slate-500 text-xs">
                —
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                {formatInteger(totals.baseUnits)}
              </td>
              <td className="py-3 px-4 text-right text-slate-500 text-xs">—</td>
              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                <div className="text-slate-100">{formatInteger(totals.promoUnits)}</div>
                <div className="text-[11px] text-emerald-400 font-normal">
                  {formatSignedInteger(totals.incrementalUnits)}
                </div>
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                <div className="text-sky-300">{formatCurrency(totals.promoRev)}</div>
                <div className="text-[11px] text-slate-400 font-normal">
                  Base {formatCurrency(totals.baseRev)}
                </div>
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                {formatPercent(totals.weightedMarginPct)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
