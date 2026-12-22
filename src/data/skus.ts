/**
 * ============================================================================
 * DATA LAYER: src/data/skus.ts
 * ============================================================================
 * Excel / Python Analogy:
 *   - Think of `SKU` (the TypeScript interface) as your pandas dtypes / SQL schema.
 *     It guarantees every row has the exact columns and types we expect.
 *   - Think of `SAMPLE_SKUS` as your `raw_data` worksheet tab or a static CSV
 *     loaded into memory via `pd.read_csv()`.
 *   - In production, a Node.js backend route (see `server.ts`) would fetch
 *     these rows from Snowflake, BigQuery, or Postgres instead of hardcoding them.
 */

/**
 * Retailer name is a string so clients can upload CSVs with any retail account
 * (e.g., Costco, Whole Foods, HEB). `RETAILERS` lists the default sample accounts.
 */
export type Retailer = string;

export const RETAILERS: readonly Retailer[] = ['Walmart', 'Target', 'Kroger'];

export interface SKU {
  /** SKU / UPC code, kept as text. Unique only together with `retailer` (see `skuRowKey`) */
  id: string;
  /** Human-readable product name */
  name: string;
  /** CPG product category */
  category: string;
  /** Retail account carrying this SKU */
  retailer: Retailer;
  /** Everyday shelf price (MSRP / EDLP) in USD */
  basePrice: number;
  /** Landed cost of goods sold (COGS) per unit in USD */
  unitCost: number;
  /** Average weekly units sold with zero promotion */
  baselineWeeklyUnits: number;
  /** Historical/planned promo discount percentage for reference (e.g., 15 = 15%) */
  promoDiscountPct: number;
  /**
   * Price elasticity / lift multiplier.
   * Formula used in `promoMath.ts`:
   *   liftPct = (activeDiscountPct / 100) * liftMultiplier
   * Example: At a 15% discount with liftMultiplier = 3.6,
   *   units lift by 0.15 * 3.6 = +54% (1.54x baseline units).
   */
  liftMultiplier: number;
}

/**
 * Unique key for one row of data. The same SKU can be sold at several retailers,
 * so `id` alone is not unique (like a two-column key in an Excel lookup).
 */
export function skuRowKey(sku: Pick<SKU, 'id' | 'retailer'>): string {
  return `${sku.id.toUpperCase()}|${sku.retailer.toUpperCase()}`;
}

/**
 * 100% synthetic sample dataset: 6 CPG SKUs across 3 major US retailers.
 * Zero external APIs or database connections required.
 */
export const SAMPLE_SKUS: SKU[] = [
  {
    id: 'SKU-101',
    name: 'Sparkling Berry Soda 12pk',
    category: 'Beverages',
    retailer: 'Walmart',
    basePrice: 6.49,
    unitCost: 2.75,
    baselineWeeklyUnits: 4200,
    promoDiscountPct: 15,
    liftMultiplier: 3.6,
  },
  {
    id: 'SKU-102',
    name: 'Organic Rolled Oats 32oz',
    category: 'Breakfast',
    retailer: 'Walmart',
    basePrice: 5.99,
    unitCost: 2.65,
    baselineWeeklyUnits: 2800,
    promoDiscountPct: 10,
    liftMultiplier: 2.8,
  },
  {
    id: 'SKU-201',
    name: 'Kettle Sea Salt Chips 8oz',
    category: 'Snacks',
    retailer: 'Target',
    basePrice: 4.79,
    unitCost: 1.95,
    baselineWeeklyUnits: 3100,
    promoDiscountPct: 20,
    liftMultiplier: 4.0,
  },
  {
    id: 'SKU-202',
    name: 'Cold Brew Concentrate 32oz',
    category: 'Beverages',
    retailer: 'Target',
    basePrice: 8.99,
    unitCost: 3.6,
    baselineWeeklyUnits: 1650,
    promoDiscountPct: 15,
    liftMultiplier: 3.4,
  },
  {
    id: 'SKU-301',
    name: 'Greek Vanilla Yogurt 24oz',
    category: 'Dairy',
    retailer: 'Kroger',
    basePrice: 5.49,
    unitCost: 2.4,
    baselineWeeklyUnits: 2400,
    promoDiscountPct: 15,
    liftMultiplier: 3.2,
  },
  {
    id: 'SKU-302',
    name: 'Crunchy Almond Butter 16oz',
    category: 'Pantry',
    retailer: 'Kroger',
    basePrice: 9.99,
    unitCost: 4.45,
    baselineWeeklyUnits: 1250,
    promoDiscountPct: 10,
    liftMultiplier: 3.8,
  },
];

/** Default slider positions when the simulator opens or resets */
export const DEFAULT_DISCOUNT_PCT = 15;
export const DEFAULT_TRADE_SPEND = 3000;

/**
 * Quick-action scenario presets (like saved Excel "Scenario Manager" views).
 * Clicking a preset instantly sets both slider input cells at once.
 */
export interface SimulationPreset {
  id: string;
  label: string;
  discountPct: number;
  tradeSpend: number;
  summary: string;
}

export const SIMULATION_PRESETS: SimulationPreset[] = [
  {
    id: 'edlp',
    label: 'EDLP Baseline',
    discountPct: 0,
    tradeSpend: 0,
    summary: 'Everyday shelf price with zero promo spend',
  },
  {
    id: 'balanced',
    label: 'Balanced Promo',
    discountPct: 15,
    tradeSpend: 3000,
    summary: 'Typical weekly feature promotion',
  },
  {
    id: 'aggressive-q4',
    label: 'Aggressive Q4',
    discountPct: 25,
    tradeSpend: 6500,
    summary: 'High-depth holiday volume & display push',
  },
  {
    id: 'clearance',
    label: 'Deep Discount Clearance',
    discountPct: 35,
    tradeSpend: 1500,
    summary: 'Steep price cut to clear excess inventory',
  },
];

