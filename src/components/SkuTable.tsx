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
import { ArrowDown, ArrowUp, ArrowUpDown, LineChart, Search, X } from 'lucide-react';
import { skuRowKey } from '../data/skus.ts';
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
  selectedSkuKey: string;
  onSelectSkuKey: (skuId: string) => void;
}

export function SkuTable({
  rows,
  activeDiscountPct,
  selectedRetailerLabel,
  selectedSkuKey,
  onSelectSkuKey,
}: SkuTableProps) {
  // Local filter + sorting state (equivalent to Excel AutoFilter + column sort)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortKey, setSortKey] = useState<SortKey>('promoRevenue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Unique sorted categories derived from the active SKU rows
  const categories = useMemo(() => {
    const unique = Array.from(new Set(rows.map((r) => r.category))).sort((a, b) =>
      a.localeCompare(b)
    );
    return unique;
  }, [rows]);

  // Reset category filter if the active retailer slicer hides that category
  const activeCategory =
    selectedCategory === 'All' || categories.includes(selectedCategory)
      ? selectedCategory
      : 'All';

  const hasActiveTableFilters =
    searchQuery.trim().length > 0 || activeCategory !== 'All';

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'retailer' ? 'asc' : 'desc');
    }
  };

  // Python / pandas analogy: df[(df['category'] == cat) & df.search(query)]
  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesCategory =
        activeCategory === 'All' || row.category === activeCategory;
      const matchesQuery =
        query.length === 0 ||
        row.name.toLowerCase().includes(query) ||
        row.id.toLowerCase().includes(query) ||
        row.category.toLowerCase().includes(query) ||
        row.retailer.toLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [rows, activeCategory, searchQuery]);

  // Equivalent to df.sort_values(by=sortKey, ascending=(sortDir == 'asc'))
  const sortedRows = useMemo(() => {
    const copy = [...filteredRows];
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
  }, [filteredRows, sortKey, sortDir]);

  // Totals row calculations on visible rows (like Excel SUBTOTAL on filtered data)
  const totals = useMemo(() => {
    const baseUnits = filteredRows.reduce((s, r) => s + r.baselineWeeklyUnits, 0);
    const promoUnits = filteredRows.reduce((s, r) => s + r.promoUnits, 0);
    const baseRev = filteredRows.reduce((s, r) => s + r.baselineRevenue, 0);
    const promoRev = filteredRows.reduce((s, r) => s + r.promoRevenue, 0);
    const promoGp = filteredRows.reduce((s, r) => s + r.promoGrossProfitBeforeSpend, 0);
    const weightedMarginPct = promoRev > 0 ? (promoGp / promoRev) * 100 : 0;

    return {
      baseUnits,
      promoUnits,
      incrementalUnits: promoUnits - baseUnits,
      baseRev,
      promoRev,
      weightedMarginPct,
    };
  }, [filteredRows]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />
    );
  };

  const renderHeaderCell = (
    label: string,
    key: SortKey,
    align: 'left' | 'right' = 'right',
    extraClass = ''
  ) => (
    <th
      scope="col"
      className={`py-2.5 px-2 text-[11px] font-medium text-slate-400 whitespace-nowrap ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${extraClass}`}
    >
      <button
        type="button"
        onClick={() => handleSort(key)}
        className={`inline-flex items-center gap-1 hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap ${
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
      {/* Section Header + Search & Category Filter Toolbar */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            SKU Breakdown ({filteredRows.length}
            {hasActiveTableFilters ? ` of ${rows.length}` : ''}{' '}
            {rows.length === 1 ? 'SKU' : 'SKUs'})
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Showing {selectedRetailerLabel} at {activeDiscountPct}% simulated promo discount.
            Row margin % is gross margin before portfolio trade spend.
          </p>
        </div>

        {/* Interactive table filters */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Search input */}
          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU name, ID, retailer..."
              aria-label="Search SKUs"
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 transition-colors"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Category dropdown filter */}
          <select
            value={activeCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter SKUs by category"
            className="h-9 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 transition-colors cursor-pointer"
          >
            <option value="All">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>

          {hasActiveTableFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="h-9 px-3 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Horizontal scroll wrapper as fallback only on narrow phones */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs sm:text-[13px]">
          <thead className="bg-slate-950/60 border-b border-slate-800">
            <tr>
              {renderHeaderCell('SKU', 'name', 'left', 'pl-5 pr-2')}
              {renderHeaderCell('Retailer', 'retailer', 'left')}
              {renderHeaderCell('Base Price', 'basePrice')}
              {renderHeaderCell('Promo Price', 'promoPrice')}
              {renderHeaderCell('Unit Cost', 'unitCost')}
              {renderHeaderCell('Base Units', 'baselineWeeklyUnits')}
              {renderHeaderCell('Elasticity', 'liftMultiplier')}
              {renderHeaderCell('Promo Units', 'promoUnits')}
              {renderHeaderCell('Promo Revenue', 'promoRevenue')}
              {renderHeaderCell('Margin %', 'promoMarginPctBeforeSpend', 'right', 'pl-2 pr-5')}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-800/70">
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 px-4 text-center">
                  <p className="text-sm text-slate-300">
                    No SKUs match your current search or category filter.
                  </p>
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="mt-3 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
                  >
                    Clear filters
                  </button>
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => {
                const isMarginNegative = row.promoMarginPctBeforeSpend < 0;
                const isSelected = skuRowKey(row) === selectedSkuKey;
                return (
                  <tr
                    key={skuRowKey(row)}
                    onClick={() => onSelectSkuKey(skuRowKey(row))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectSkuKey(skuRowKey(row));
                      }
                    }}
                    tabIndex={0}
                    aria-selected={isSelected}
                    className={`cursor-pointer transition-colors outline-none focus-visible:bg-sky-500/15 ${
                      isSelected
                        ? 'bg-sky-500/10 hover:bg-sky-500/15'
                        : 'hover:bg-slate-800/40'
                    }`}
                  >
                    {/* SKU name + compact metadata; sky icon implicitly marks charted SKU */}
                    <td className="py-2.5 pl-5 pr-2 text-left">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`font-medium truncate ${
                            isSelected ? 'text-sky-300' : 'text-slate-100'
                          }`}
                        >
                          {row.name}
                        </span>
                        {isSelected && (
                          <LineChart
                            className="w-3.5 h-3.5 text-sky-400 shrink-0"
                            aria-label="Displayed in Price Elasticity chart above"
                          />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 whitespace-nowrap">
                        {row.id}
                        <span className="mx-1 text-slate-600">·</span>
                        {row.category}
                        <span className="mx-1 text-slate-600">·</span>
                        Plan {row.promoDiscountPct}%
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-left text-xs text-slate-300 whitespace-nowrap">
                      {row.retailer}
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatCurrency(row.basePrice, true)}
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-sky-300 whitespace-nowrap">
                      {formatCurrency(row.promoPrice, true)}
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatCurrency(row.unitCost, true)}
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatInteger(row.baselineWeeklyUnits)}
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {row.liftMultiplier.toFixed(1)}x
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-slate-100">{formatInteger(row.promoUnits)}</div>
                      <div className="text-[11px] text-emerald-400">
                        {formatSignedInteger(row.incrementalUnits)}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-slate-100">{formatCurrency(row.promoRevenue)}</div>
                      <div className="text-[11px] text-slate-400">
                        Base {formatCurrency(row.baselineRevenue)}
                      </div>
                    </td>

                    <td
                      className={`py-2.5 pl-2 pr-5 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        isMarginNegative ? 'text-rose-400' : 'text-slate-100'
                      }`}
                    >
                      {formatPercent(row.promoMarginPctBeforeSpend)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {/* Summary totals row (only shown when at least one SKU matches) */}
          {sortedRows.length > 0 && (
            <tfoot className="bg-slate-950/70 border-t border-slate-700">
              <tr className="font-medium">
                <td
                  colSpan={2}
                  className="py-2.5 pl-5 pr-2 text-left text-slate-200 whitespace-nowrap"
                >
                  Total / Weighted Avg
                  <span className="ml-2 text-[11px] font-normal text-slate-400">
                    ({selectedRetailerLabel}
                    {activeCategory === 'All' ? '' : ` · ${activeCategory}`})
                  </span>
                </td>
                <td colSpan={3} className="py-2.5 px-2 text-right text-slate-500 text-xs">
                  —
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                  {formatInteger(totals.baseUnits)}
                </td>
                <td className="py-2.5 px-2 text-right text-slate-500 text-xs">—</td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  <div className="text-slate-100">{formatInteger(totals.promoUnits)}</div>
                  <div className="text-[11px] text-emerald-400 font-normal">
                    {formatSignedInteger(totals.incrementalUnits)}
                  </div>
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  <div className="text-sky-300">{formatCurrency(totals.promoRev)}</div>
                  <div className="text-[11px] text-slate-400 font-normal">
                    Base {formatCurrency(totals.baseRev)}
                  </div>
                </td>
                <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                  {formatPercent(totals.weightedMarginPct)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
