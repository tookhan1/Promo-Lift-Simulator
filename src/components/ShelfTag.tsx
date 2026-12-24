/**
 * The shelf price tag for the selected SKU. It changes live with the discount
 * slider: a white everyday tag at 0%, a yellow promo tag as soon as there is a deal.
 */

import {
  type SkuSimulationRow,
  formatCurrency,
  getDiscountThresholds,
} from '../utils/promoMath.ts';

export function ShelfTag({ row }: { row: SkuSimulationRow }) {
  const isPromo = row.appliedDiscountPct > 0;
  const [dollars, cents] = row.promoPrice.toFixed(2).split('.');
  const unitProfit = row.promoPrice - row.unitCost;
  const { breakEvenDiscountPct } = getDiscountThresholds(row);

  return (
    <div
      className={`rounded-md border-2 border-tag-ink px-4 pb-3 pt-3.5 text-tag-ink transition-colors duration-200 ${
        isPromo ? 'bg-tag' : 'bg-paper'
      }`}
    >
      <div className="flex items-start justify-between gap-3 text-[15px] leading-tight font-stretch-87.5%">
        <span className="font-bold">{row.name}</span>
        <span className="shrink-0">{row.retailer}</span>
      </div>

      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="font-stretch-extra-condensed font-extrabold leading-[0.8]">
          <span className="sr-only">
            {isPromo ? 'Promo price' : 'Everyday price'} {formatCurrency(row.promoPrice, true)}
          </span>
          <span aria-hidden="true" className="flex items-start">
            <span className="mt-1 text-3xl leading-none">$</span>
            <span className="text-[84px] leading-[0.82] tracking-[-0.02em]">{dollars}</span>
            <span className="mt-0.5 text-[38px] leading-[0.9]">{cents}</span>
          </span>
        </div>
        <div className="pb-0.5 text-right text-[15px] leading-snug font-stretch-87.5%">
          {isPromo ? (
            <>
              <div>Was {formatCurrency(row.basePrice, true)}</div>
              <div className="font-bold">
                Save {formatCurrency(row.basePrice - row.promoPrice, true)}
              </div>
            </>
          ) : (
            <div>Everyday price</div>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap justify-between gap-x-3 border-t-2 border-tag-ink pt-2 text-[13px] leading-snug">
        <span>
          {unitProfit >= 0
            ? `${formatCurrency(unitProfit, true)} a unit after cost`
            : `Below cost by ${formatCurrency(-unitProfit, true)} a unit`}
        </span>
        <span>
          {breakEvenDiscountPct === null
            ? 'No discount pays back'
            : `Breaks even at ${breakEvenDiscountPct.toFixed(1)}% off`}
        </span>
      </div>
    </div>
  );
}
