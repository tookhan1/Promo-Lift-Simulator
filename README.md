# CPG Promo Lift & Margin Simulator

An interactive trade promotion simulator for modeling discount depth, unit lift, gross margin %, ROI, and price elasticity across retailers. It runs entirely in your web browser with built-in sample data—no paid APIs, database, or API keys required.

## Live Demo (Nothing to Install)

Open the simulator directly in your browser—no downloads, coding, or setup needed:

**[Open CPG Promo Lift & Margin Simulator](https://cpg-promo-lift-margin-simulator.ai.studio)**

`https://cpg-promo-lift-margin-simulator.ai.studio`

From there, you can adjust the **Promo Discount %** and **Trade Spend ($)** sliders, test quick scenarios, inspect each SKU's **Price Elasticity** curve, upload your own CSV file, and export clean Excel-ready CSV reports.

---

## Importing Your Own Data (CSV Upload)

Click **Import CSV** inside the app to upload a `.csv` file with your own SKUs. A downloadable template is built right into the upload window.

Your file must include these **8 required column headers** (column order does not matter; extra spaces and capitalization are cleaned automatically):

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

### Automatic Data Cleaning
- Strips Excel BOM characters, blank trailing rows, and extra spaces.
- Removes `$`, commas (`,`), `%`, and trailing `x` from numeric columns.
- Standardizes ALL-CAPS or all-lowercase category and retailer labels.
- Deduplicates repeated `sku_id` rows (keeping the latest row).
- Flags invalid rows with exact Excel row numbers before loading them.

All uploaded files stay inside your browser tab—nothing is uploaded to an external server or database.

---

## Price Elasticity & Margin Formulas

```text
Lift %       = (Promo Discount % / 100) × Elasticity Multiplier
Promo Units  = ROUND(Baseline Weekly Units × (1 + Lift %), 0)
Promo Price  = Base Price × (1 - Promo Discount % / 100)
Net ROI %    = (Incremental Gross Profit - Trade Spend) ÷ Trade Spend
```

---

## Optional: Run Your Own Copy on Your Computer

**Most users can skip this entire section**—just use the live web link at the top!

These steps are only for someone who wants to copy the source files onto their own laptop to edit or customize the code. *(You don't need Node.js to use the live website, because the website already runs it for you in the cloud; you only need it to run a copy locally on your own computer.)*

### Step 1: Open Your Terminal
- **Mac:** Press `Cmd + Space`, type **Terminal**, and press **Enter**.
- **Windows:** Press the **Windows key**, type **PowerShell**, and press **Enter**.

### Step 2: Check / Install Node.js (One-Time, Directly in Terminal)
Type `node -v` and press **Enter**. If you see a version number (like `v22.x.x`), skip to Step 3. Otherwise, install it with one command:

- **Windows (PowerShell):**
  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```
- **Mac (Terminal with Homebrew):**
  ```bash
  brew install node
  ```
*(If a command isn't found, you can download the standard LTS installer from [nodejs.org](https://nodejs.org/). Close and reopen your terminal afterward.)*

### Step 3: Copy This Project to Your Computer
Replace the placeholder URL below with this GitHub page's URL (from the green **`<> Code`** button at the top of the repo), or click **Download ZIP** instead and unzip it.

```bash
git clone <YOUR-GITHUB-REPO-URL>
```

### Step 4: Enter the Folder, Install, and Start
Run these three lines one at a time (replace `YOUR-REPO-NAME` with the folder name):

```bash
cd YOUR-REPO-NAME
npm install
npm run dev
```

*(Tip: After typing `cd `, you can also drag and drop the unzipped folder right into the terminal window and press Enter.)*

Open **`http://localhost:3000`** in your browser. Keep the terminal window open while using the app, and press **`Ctrl + C`** whenever you want to stop it.

### Optional Backend Example
The simulator works completely offline with just `npm run dev`. To also test the example Express API route (`GET /api/skus`), run:

```bash
npx tsx server.ts
```

---

## Project Structure

- `src/data/skus.ts` — Synthetic sample SKU dataset, TypeScript schema, and preset scenarios
- `src/utils/promoMath.ts` — Pure formula engine, retailer grouping, CSV export, filename builder, and elasticity curve helper
- `src/utils/csvIngest.ts` — Strict-header CSV parser, validator, data cleaner, and template generator
- `src/components/RetailerRevenueChart.tsx` — Grouped bar chart (Baseline vs. Promo Revenue)
- `src/components/MarginSensitivityChart.tsx` — Price Elasticity & Margin curve with interactive info popover
- `src/components/SkuTable.tsx` — Searchable, category-filterable, sortable SKU table
- `src/components/DataImportModal.tsx` — CSV upload, cleaning report, and template download modal
- `src/components/StackExplainerDrawer.tsx` — Side drawer mapping React/Node concepts to Excel and Python
- `server.ts` — Optional Express route example (`GET /api/skus`)
