# CPG Promo Lift & Margin Simulator

A lightweight, 100% client-side React + Node.js simulator for modeling trade promotion discount depth, unit lift, gross margin compression, ROI, and price elasticity across retailers—designed to be easy to read for Excel, Power BI, and Python/pandas analysts.

Zero external APIs or API keys are required.

## Run Locally (After Cloning from GitHub)

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

To run the optional Express backend example route (`GET /api/skus`):

```bash
npx tsx server.ts
```

## Importing Your Own Client CSV

Click **Import CSV** in the app header area to upload a `.csv` file. Your file must include these **8 required column headers** (order doesn't matter; extra whitespace and casing are normalized automatically):

| Header | Required | Description | Example |
| --- | --- | --- | --- |
| `sku_id` | Yes | Unique product code (duplicates keep latest row) | `SKU-401` |
| `sku_name` | Yes | Product display name | `Sparkling Citrus 12pk` |
| `category` | Yes | Product category | `Beverages` |
| `retailer` | Yes | Retail account name (any retailer is supported) | `Walmart` |
| `base_price` | Yes | Everyday shelf price (`$6.99` or `6.99`) | `6.99` |
| `unit_cost` | Yes | Landed unit COGS (`$2.85` or `2.85`) | `2.85` |
| `baseline_weekly_units` | Yes | Average non-promo weekly units (`3,800` or `3800`) | `3800` |
| `lift_multiplier` | Yes | Price elasticity multiplier (`3.4` or `3.4x`) | `3.4` |
| `planned_discount_pct` | Optional | Reference planned discount % (defaults to `15`) | `15` |

### Automatic Data Cleaning Included
- Strips Excel UTF-8 BOM headers, blank trailing rows, and extra whitespace.
- Removes currency symbols (`$`), thousands separators (`,`), `%`, and trailing `x` from numeric columns.
- Standardizes ALL-CAPS or all-lowercase category/retailer labels.
- Deduplicates repeated `sku_id` rows (keeping the latest row).
- Flags invalid rows with exact Excel row numbers and explanations before loading into the simulator.

## Price Elasticity Formula

```text
Lift %       = (Promo Discount % / 100) × Lift Multiplier
Promo Units  = ROUND(Baseline Weekly Units × (1 + Lift %), 0)
Promo Price  = Base Price × (1 - Promo Discount % / 100)
Net ROI %    = (Incremental Gross Profit - Trade Spend) ÷ Trade Spend
```

## Project Structure

- `src/data/skus.ts` — Synthetic sample SKU dataset, TypeScript schema, and preset scenarios
- `src/utils/promoMath.ts` — Pure formula engine, retailer grouping, CSV export, and elasticity curve helper
- `src/utils/csvIngest.ts` — Strict-header CSV parser, validator, data cleaner, and template generator
- `src/components/RetailerRevenueChart.tsx` — Grouped bar chart (Baseline vs. Promo Revenue)
- `src/components/MarginSensitivityChart.tsx` — Price Elasticity & Margin curve with info popover
- `src/components/SkuTable.tsx` — Searchable, category-filterable, sortable SKU table
- `src/components/DataImportModal.tsx` — CSV upload, cleaning report, and template download modal
- `src/components/StackExplainerDrawer.tsx` — Side drawer mapping React/Node concepts to Excel/Python
- `server.ts` — Optional Express route example (`GET /api/skus`)
