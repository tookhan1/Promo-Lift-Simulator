
# CPG Promo Lift & Margin Simulator

An interactive trade promotion optimization (TPO) web app for modeling discount depth, unit lift, gross margin %, ROI, and price elasticity across retail accounts. Built for CPG revenue growth management (RGM), pricing, and BI workflows—running **100% client-side in the browser** with zero paid APIs, database setup, or API keys required.

## Live Demo (Nothing to Install)

Open the simulator directly in your browser—no downloads, coding, or setup needed:

**[Open CPG Promo Lift & Margin Simulator](https://cpg-promo-lift-margin-simulator.ai.studio)**

`https://cpg-promo-lift-margin-simulator.ai.studio`

From there, you can adjust the **Promo Discount %** and **Trade Spend ($)** sliders, test quick scenarios, inspect each SKU's **Price Elasticity** curve, upload your own CSV file, and export an Excel report or a PowerPoint deck.

[![The simulator at 15% off: a yellow shelf tag, the discount and trade spend sliders, and the profit curve](images/cpg-promo-lift-simulator.png)](https://cpg-promo-lift-margin-simulator.ai.studio)

---

## Why I Built This

CPG analysts typically run promo what-if scenarios across static Excel tabs that are hard to share with cross-functional partners. This simulator turns that workflow into a clean, shareable web dashboard where anyone can test trade promotion assumptions, inspect SKU-level price elasticity, upload custom retail data, and export Excel-ready reports in seconds.

## Key Features

- **Interactive Promo Modeling:** Adjust **Promo Discount % (0%–40%)** and **Fixed Trade Spend ($)** to recalculate Incremental Units, Gross Revenue, Promo Margin %, Net Incremental Profit, and ROI in real time.
- **Plain-English Verdict & Draggable Profit Curve:** The page opens with one sentence, such as "15% off earns $4,081 more a week than no promo". The curve below shows net incremental profit at every discount from 0% to 40%, where the promo beats no promo, and the best discount. Drag the handle to try another one.
- **Live Shelf Tag:** The selected SKU appears as a shelf price tag that updates with the discount, including the saving, unit profit and break-even discount.
- **Dark and Light Mode:** Dark is the default. The switch in the header remembers your choice in this browser.
- **One-Click Scenario Presets:** Instantly switch between **EDLP Baseline**, **Balanced Promo**, **Aggressive Q4**, and **Deep Discount Clearance**.
- **Retailer Revenue Comparison & Cross-Filtering:** Bar chart comparing Baseline vs. Promo Revenue across accounts; click any retailer to filter the whole page.
- **Price Elasticity & Margin Curve:** Evaluates any SKU from 0% to 40% discount with live break-even (vs no promo) and zero-margin discount callouts, hover readout, and an interactive **`i`** explainer popover covering elasticity theory, benchmarks, and formulas.
- **Client CSV Upload & Auto-Cleaning:** Strict-header `.csv` ingestion pipeline (with downloadable template) that strips Excel BOMs, `$`, thousands commas, `%`, trailing `x`, blank rows, and casing inconsistencies. It shows which rows were skipped, replaced, or look suspicious before loading data.
- **Excel Report Export (`.xlsx`):** A formatted workbook with live formulas and tabs for the summary, raw data, retailers, discount curve, optimizer, scenarios and notes. The Summary tab has two Excel charts, weekly profit by discount and weekly revenue by retailer. Change the discount or trade spend there and the results and charts recalculate.
- **Raw Data Tab:** One plain table with one row per SKU and retailer, for PivotTables, Power BI or pandas. The other calculated tabs read from it. Product codes stay text, so leading zeros survive. Saved as a CSV, it can be imported back into the simulator.
- **PowerPoint Executive Deck Export (`.pptx`):** Generates a 7-slide widescreen executive deck client-side via `pptxgenjs`: cover, KPI cards with profit bridge and takeaways, an editable chart of revenue by retailer, a slide that shows which SKUs earn more or less than no promo at your discount, SKU breakdown, optimizer results, and a side-by-side comparison of the quick scenarios. Saved scenarios add an eighth slide. Every slide names the discount, trade spend and retailer you picked, and the deck only covers that retailer. It uses the same dark green and yellow as the simulator, with yellow marking the promo you are testing.
- **Multi-SKU Optimization Solver & Scenario Comparison:** Dedicated **Optimizer & Scenarios** tab that solves for the profit-maximizing discount % per SKU under configurable Margin Floor %, Max Discount Cap %, and Trade Spend Budget Cap constraints (with one-click presets), compares Uniform vs. Optimized results, and saves multiple runs locally for side-by-side comparison. The Scenarios tab of the Excel report lists them all.
- **Search, Filter & Sort Table:** Client-side SKU search, dynamic category dropdown, clickable column sorting, and live filtered totals.
- **Explain This Stack Drawer:** Built-in architectural guide translating React, state, and Node.js concepts into plain-English Excel, Power BI, and Python/pandas analogies.

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons
- **Data & Exports:** Pure TypeScript formula engine, RFC 4180 CSV parser/cleaner, `pptxgenjs` (`.pptx` export), `jszip` (`.xlsx` export), custom responsive SVG charts
- **Backend Pattern (Optional):** Node.js / Express example route (`GET /api/skus` in `server.ts`) illustrating where live SQL/ERP data connects

---

## Importing Your Own Data (CSV Upload)

Click **Import CSV** inside the app to upload a `.csv` file with your own SKUs (or download the built-in template). 

To load an exported report back in, open its **Raw data** tab in Excel, choose **File > Save As > CSV UTF-8**, and import that file. Excel saves only the tab that is open. The simulator reads the first nine columns and works out the rest again.

Your file must include these **8 required column headers** (column order does not matter; extra spaces and capitalization are cleaned automatically):

| Header | Required | Description | Accepted Example |
| --- | --- | --- | --- |
| `sku_id` | Yes | Product code, kept as text. The same code can appear once per retailer | `SKU-401` |
| `sku_name` | Yes | Product display name | `Sparkling Citrus 12pk` |
| `category` | Yes | Product category | `Beverages` |
| `retailer` | Yes | Retail account name (any retailer is supported) | `Walmart` |
| `base_price` | Yes | Everyday shelf price | `$6.99` or `6.99` |
| `unit_cost` | Yes | Landed unit COGS | `$2.85` or `2.85` |
| `baseline_weekly_units` | Yes | Average non-promo weekly units | `3,800` or `3800` |
| `lift_multiplier` | Yes | Price elasticity multiplier | `3.4` or `3.4x` |
| `planned_discount_pct` | Optional | Reference planned discount % (defaults to `15`) | `15` |

### Automatic Data Cleaning
- Strips Excel BOM characters, blank trailing rows, and extra spaces.
- Removes `$`, thousands commas, `%`, and trailing `x` from numeric columns.
- Standardizes ALL-CAPS or all-lowercase category and retailer labels (short names such as HEB and CVS stay in capitals).
- Replaces a row only when both `sku_id` and `retailer` repeat, keeps the latest one, and lists each replacement.
- Skips invalid rows with exact Excel row numbers, including decimal commas (`6,49`) and codes Excel has shortened (`1.23457E+11`).
- Stops on an unclosed quotation mark or a semicolon/tab-separated file instead of losing rows.
- Loads but flags suspicious values, such as unit cost at or above base price, a lift multiplier above 10, or an 11-digit code that may have lost its leading zero in Excel.

All uploaded files stay inside your browser tab—nothing is uploaded to an external server or database.


---

## Price Elasticity & Margin Formulas

```text
Lift %       = (Promo Discount % / 100) × Elasticity Multiplier
Promo Units  = ROUND(Baseline Weekly Units × (1 + Lift %), 0)
Promo Price  = Base Price × (1 - Promo Discount % / 100)
Gross Profit = Promo Units × (Promo Price - Unit Cost)
Net Profit   = Incremental Gross Profit - Trade Spend
Markdown     = Promo Units × (Base Price - Promo Price)

ROI on Total Promo Cost % = Net Profit ÷ (Markdown + Trade Spend)
ROI on Fixed Spend Only % = Net Profit ÷ Trade Spend

Zero-Margin Discount %          = (Base Price - Unit Cost) ÷ Base Price
Break-Even Discount vs No Promo = Zero-Margin Discount - 1 ÷ Elasticity Multiplier
```

---

## Optional: Run Locally

Most visitors should simply open the **[live web demo](https://cpg-promo-lift-margin-simulator.ai.studio)**—no installation or terminal required.

To run or customize a local copy on your computer, you only need **Node.js (LTS)**:

1. **Open your terminal** — **Terminal** on Mac (`Cmd + Space`) or **PowerShell** on Windows.
2. **Verify or install Node.js** (`node -v`). If not installed:
   - Windows: `winget install OpenJS.NodeJS.LTS`
   - Mac (Homebrew): `brew install node`
   - Or download the LTS installer from [nodejs.org](https://nodejs.org/).
3. **Clone the repository and start the app** *(or click the green **`<> Code` → Download ZIP** button)*:
   ```bash
   git clone https://github.com/tookhan1/Promo-Lift-Simulator.git
   cd Promo-Lift-Simulator
   npm install
   npm run dev
   ```
4. Open **`http://localhost:3000`** in your browser. Press `Ctrl + C` in the terminal to stop it.

*(Optional)* To test the standalone Express backend route example (`GET /api/skus`), run `npx tsx server.ts`.

---

## Project Structure

```text
├── server.ts                              # Optional Node.js / Express API route example (/api/skus)
└── src/
    ├── App.tsx                            # State orchestration, inputs rail, verdict, profit bridge & layout
    ├── index.css                          # Colors of dark and light mode (deckTheme.ts repeats them), font and slider styles
    ├── data/skus.ts                       # TypeScript SKU schema, synthetic dataset & scenario presets
    ├── utils/
    │   ├── promoMath.ts                   # Pure formulas, aggregations, profit curve & verdict
    │   ├── chartScale.ts                  # Round axis numbers and labels for the charts
    │   ├── csvIngest.ts                   # Strict-header CSV parser, validator, cleaner & template builder
    │   ├── download.ts                    # Saves a file from the browser
    │   ├── exportWorkbook.ts              # Excel report: tabs, columns, formulas and charts
    │   ├── xlsx.ts                        # Small Excel file writer used by the report
    │   ├── xlsxCharts.ts                  # Excel charts that follow the cells they point to
    │   ├── exportDeck.ts                  # Client-side PowerPoint (.pptx) deck: slides 1 to 3 and 5
    │   ├── deckProfitSlide.ts             # Deck slide 4: SKUs that win or lose at this discount
    │   ├── deckScenarioSlides.ts          # Deck slides 6 to 8: optimizer, benchmarks, saved scenarios
    │   ├── deckTheme.ts                   # Deck colors, fonts, header, footer, KPI cards and table cells
    │   └── optimizer.ts                   # Constrained Multi-SKU optimization solver & scenario benchmarks
    ├── hooks/useElementWidth.ts           # Lets charts draw at real size on any screen
    ├── hooks/useTheme.ts                  # Dark or light mode, saved in the browser
    └── components/
        ├── ui.tsx                         # Shared buttons, sliders, presets & comparison table
        ├── ShelfTag.tsx                   # Live shelf price tag for the selected SKU
        ├── ProfitCurve.tsx                # Draggable profit-by-discount curve
        ├── RetailerRevenueChart.tsx       # Interactive bar chart with cross-filtering
        ├── MarginSensitivityChart.tsx     # Price Elasticity & Margin curve with info popover
        ├── ScenarioPlannerTab.tsx         # Optimizer solver & saved scenario comparison tab
        ├── SkuTable.tsx                   # Searchable, filterable, sortable SKU breakdown table
        ├── DataImportModal.tsx            # Drag-and-drop CSV upload & cleaning report modal
        └── StackExplainerDrawer.tsx       # Plain-English Excel/Python-to-React architecture guide
```

