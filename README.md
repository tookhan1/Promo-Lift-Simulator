
# CPG Promo Lift & Margin Simulator

An interactive trade promotion optimization (TPO) web app for modeling discount depth, unit lift, gross margin %, ROI, and price elasticity across retail accounts. Built for CPG revenue growth management (RGM), pricing, and BI workflows—running **100% client-side in the browser** with zero paid APIs, database setup, or API keys required.

## Live Demo (Nothing to Install)

Open the simulator directly in your browser—no downloads, coding, or setup needed:

**[Open CPG Promo Lift & Margin Simulator](https://cpg-promo-lift-margin-simulator.ai.studio)**

`https://cpg-promo-lift-margin-simulator.ai.studio`

From there, you can adjust the **Promo Discount %** and **Trade Spend ($)** sliders, test quick scenarios, inspect each SKU's **Price Elasticity** curve, upload your own CSV file, and export clean Excel-ready CSV reports.

<img width="1240" height="902" alt="image" src="https://github.com/user-attachments/assets/c60d2bac-2b28-4aca-a961-2d90dff2dc24" />

---

## Why I Built This

CPG analysts typically run promo what-if scenarios across static Excel tabs that are hard to share with cross-functional partners. This simulator turns that workflow into a clean, shareable web dashboard where anyone can test trade promotion assumptions, inspect SKU-level price elasticity, upload custom retail data, and export Excel-ready reports in seconds.

## Key Features

- **Interactive Promo Modeling:** Adjust **Promo Discount % (0%–40%)** and **Fixed Trade Spend ($)** to recalculate Incremental Units, Gross Revenue, Promo Margin %, Net Incremental Profit, and ROI in real time.
- **One-Click Scenario Presets:** Instantly switch between **EDLP Baseline**, **Balanced Promo**, **Aggressive Q4**, and **Deep Discount Clearance**.
- **Retailer Revenue Comparison & Cross-Filtering:** Grouped bar chart comparing Baseline vs. Promo Revenue across accounts; click any retailer bar group to slice KPIs, the profit bridge, and the SKU table.
- **Price Elasticity & Margin Curve:** Evaluates any SKU from 0% to 40% discount with a live break-even discount callout, hover readout, and an interactive **`i`** explainer popover covering elasticity theory, benchmarks, and formulas.
- **Client CSV Upload & Auto-Cleaning:** Strict-header `.csv` ingestion pipeline (with downloadable template) that strips Excel BOMs, `$`, commas, `%`, trailing `x`, blank rows, casing inconsistencies, and duplicate SKU IDs—displaying a clear row-level validation report before loading data.
- **Excel-Ready CSV Export:** Downloads a clean, standardized, date-stamped report (e.g., `CPG_Promo_Simulator_All_Retailers_15Pct_Discount_3000_Trade_Spend_2026-12-20.csv`) containing both a KPI summary block and raw numeric SKU rows ready for Excel formulas.
- **Search, Filter & Sort Table:** Client-side SKU search, dynamic category dropdown, clickable column sorting, and live filtered totals.
- **Explain This Stack Drawer:** Built-in architectural guide translating React, state, and Node.js concepts into plain-English Excel, Power BI, and Python/pandas analogies.

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons
- **Data & Math Layer:** Pure TypeScript formula engine, RFC 4180 CSV parser/cleaner, custom responsive SVG charts (zero heavy charting dependencies)
- **Backend Pattern (Optional):** Node.js / Express example route (`GET /api/skus` in `server.ts`) illustrating where live SQL/ERP data connects

---

## Importing Your Own Data (CSV Upload)

Click **Import CSV** inside the app to upload a `.csv` file with your own SKUs (or download the built-in template). 

Your file must include these **8 required column headers** (column order does not matter; extra spaces and capitalization are cleaned automatically):

| Header | Required | Description | Accepted Example |
| --- | --- | --- | --- |
| `sku_id` | Yes | Unique product code (duplicates keep latest row) | `SKU-401` |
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
Gross Profit = Promo Units × (Promo Price - Unit Cost)
Net ROI %    = (Incremental Gross Profit - Trade Spend) ÷ Trade Spend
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
    ├── App.tsx                            # State orchestration, KPI cards, profit bridge, presets & layout
    ├── data/skus.ts                       # TypeScript SKU schema, synthetic dataset & scenario presets
    ├── utils/
    │   ├── promoMath.ts                   # Pure formulas, aggregations, elasticity curve & CSV export
    │   └── csvIngest.ts                   # Strict-header CSV parser, validator, cleaner & template builder
    └── components/
        ├── RetailerRevenueChart.tsx       # Interactive grouped bar chart with cross-filtering
        ├── MarginSensitivityChart.tsx     # Price Elasticity & Margin curve with info popover
        ├── SkuTable.tsx                   # Searchable, filterable, sortable SKU breakdown table
        ├── DataImportModal.tsx            # Drag-and-drop CSV upload & cleaning report modal
        └── StackExplainerDrawer.tsx       # Plain-English Excel/Python-to-React architecture guide
```




















































# CPG Promo Lift & Margin Simulator DRAFT 1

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

@@ -49,71 +55,50 @@ All uploaded files stay inside your browser tab—nothing is uploaded to an exte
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






# CPG Promo Lift & Margin Simulator DRAFT 2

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
@@ -85,14 +32,18 @@ Your file must include these **8 required column headers** (order does not matte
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
@@ -101,6 +52,60 @@ Promo Price  = Base Price × (1 - Promo Discount % / 100)
Net ROI %    = (Incremental Gross Profit - Trade Spend) ÷ Trade Spend
```



























