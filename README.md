# CPG Promo Lift & Margin Simulator

An interactive, browser-based trade promotion simulator for modeling discount depth, unit lift, gross margin %, ROI, and price elasticity across retailers. It runs **100% locally in the browser** with built-in sample data—no paid APIs, database, or API keys required.

## Try the Live Demo First

If you just want to test the simulator without installing anything on your computer, open the live web link below:

- **Live Demo:** [https://ais-pre-lesc2nt4uk5xamkfkkj76h-802489142427.us-east1.run.app](https://ais-pre-lesc2nt4uk5xamkfkkj76h-802489142427.us-east1.run.app)

*(To create this link from Google AI Studio, click **Publish** or **Share** and copy the URL into this line after pushing to GitHub.)*

---

## How to Run This on Your Own Computer (Step-by-Step)

You do **not** need to be a software engineer to run this locally. Follow these steps once.

### 1. Install Node.js (one-time setup)
Download and install the **LTS** version of Node.js from [nodejs.org](https://nodejs.org/). Node.js is what runs the local preview server on your computer.

### 2. Get the Project Files from GitHub
"Cloning" simply means copying this project folder from GitHub onto your computer. Pick whichever option feels easier:

- **Option A — Download ZIP (easiest, no Git needed)**
  1. On this GitHub page, click the green **`<> Code`** button near the top right.
  2. Click **Download ZIP**.
  3. Unzip (extract) the downloaded folder somewhere easy to find, like your Desktop or Documents.

- **Option B — Clone with Git (command line)**
  1. Open **Terminal** (Mac) or **Command Prompt / PowerShell** (Windows).
  2. Paste this command (replace the URL with your actual GitHub repository link):
     ```bash
     git clone https://github.com/YOUR-USERNAME/YOUR-REPO-NAME.git
     ```
  3. This creates a new folder containing all the project files on your computer.

### 3. Open the Folder in Your Terminal
In **Terminal** (Mac) or **Command Prompt / PowerShell** (Windows), type `cd ` (with a space after it), then **drag and drop the project folder** right into the window and press **Enter**.

*(Example: `cd Desktop/cpg-promo-simulator` — `cd` just means "change directory / open this folder".)*

### 4. Install Packages (first time only)
Run:
```bash
npm install
```
This downloads the React and styling libraries listed in `package.json`. It usually takes 20–60 seconds and only needs to be run once.

### 5. Start the App
Run:
```bash
npm run dev
```
You should see a message saying the server is running at **`http://localhost:3000`**.

### 6. Open in Your Browser
Go to **`http://localhost:3000`** in Chrome, Safari, Edge, or Firefox.

> **Good to know:** Keep the Terminal window open while you're using the simulator. When you're done, press **`Ctrl + C`** inside that window to stop it.

### Optional: Try the Node.js / Express Backend Route
The simulator works completely offline without this, but if you want to explore the example backend API route (`GET /api/skus`):
```bash
npx tsx server.ts
```

---

## Importing Your Own Client CSV

Click **Import CSV** inside the app to upload a `.csv` file. You can download a ready-to-fill template right inside the upload dialog.

Your file must include these **8 required column headers** (order does not matter; extra spaces and capitalization are cleaned automatically):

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
- Removes currency symbols (`$`), commas (`,`), `%`, and trailing `x` from numeric columns.
- Standardizes ALL-CAPS or all-lowercase category and retailer labels.
- Deduplicates repeated `sku_id` rows (keeping the latest row).
- Flags invalid rows with exact Excel row numbers and explanations before loading data into the simulator.

## Price Elasticity Formula

```text
Lift %       = (Promo Discount % / 100) × Elasticity Multiplier
Promo Units  = ROUND(Baseline Weekly Units × (1 + Lift %), 0)
Promo Price  = Base Price × (1 - Promo Discount % / 100)
Net ROI %    = (Incremental Gross Profit - Trade Spend) ÷ Trade Spend
```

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
