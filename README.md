# CPG Promo Lift & Margin Simulator

Test a trade promotion before you run it. Set a discount and trade spend, and see what happens to units, margin, profit and ROI.

### [Open the live simulator](https://cpg-promo-lift-margin-simulator.ai.studio)

There is nothing to install. It opens on sample data, and you can load your own.

[![The simulator at 15% off: a yellow shelf tag, the discount and trade spend sliders, and the profit curve](images/cpg-promo-lift-simulator.png)](https://cpg-promo-lift-margin-simulator.ai.studio)

> All sample data is synthetic. Retailer names are only labels, and none of the figures describe real companies.

**On this page:** [What it answers](#what-it-answers) · [Try it in two minutes](#try-it-in-two-minutes) · [Read the results](#read-the-results) · [Tips and tricks](#tips-and-tricks) · [Use your own data](#use-your-own-data) · [Exports](#exports) · [How the math works](#how-the-math-works) · [Run it on your computer](#run-it-on-your-computer) · [Make it your own](#make-it-your-own)

## What it answers

- Does this promo earn more than running no promo at all?
- Which discount earns the most, and where does it start losing money?
- Which products should get a deeper or a lighter discount?

Promo what-ifs usually live in spreadsheets that are hard to share. I built this so anyone can open a page, test a promo, and still leave with an Excel or PowerPoint file.

A bigger discount sells more, which can hide a loss. In the sample data, 15% off earns **$4,081 more** a week than no promo. At 30% off, units double, but the promo earns **$4,351 less**.

## Try it in two minutes

1. **[Open the simulator](https://cpg-promo-lift-margin-simulator.ai.studio).** It starts at 15% off with $3,000 of trade spend. The headline tells you if the promo beats no promo.
2. **Drag the yellow handle** on the profit curve to 30%. The headline changes to a loss.
3. **Select "Try 14% off".** That is the best single discount for the sample data.
4. **Pick a row in the SKU table.** The shelf tag and the elasticity chart switch to that product.
5. **Open "Optimizer & scenarios".** It finds the best discount for each product. Together they earn about $160 more a week than 14% off everything.
6. **Export** the result to Excel or PowerPoint.

![The optimizer tab: limits on the left, and a table comparing one discount for everything with a separate discount for each SKU](images/optimizer.png)

## Read the results

| On screen | What it means |
| --- | --- |
| **Headline** | Profit after trade spend, compared with running no promo |
| **Profit at every discount** | Green beats no promo, red loses to it. The top of the curve is the best discount |
| **Breaks even at** (shelf tag) | The deepest discount where this product still earns as much as no promo, before trade spend |
| **Profit bridge** | Extra gross profit, minus trade spend, equals net incremental profit |
| **ROI on total promo cost** | Profit ÷ (price discounts + trade spend). Use this one to compare promos |
| **ROI on fixed spend only** | Profit ÷ trade spend. It leaves out the cost of the price cut, so it looks much higher |
| **Set by** (optimizer) | Why the optimizer stopped at that discount: the product's own best, or one of your limits |

## Tips and tricks

**Find the right discount**

- **Watch profit, not revenue.** In the sample data, 35% off adds the most revenue and loses $10,603 a week.
- **Start with trade spend at $0** to see what the discount does alone. Then add the spend back to see what it has to pay for.
- **Lower the trade spend when you filter to one retailer.** It is one fixed cost and is not split between retailers. In the sample data, $3,000 pays off across all three retailers but not at any single one.

**Get elasticity right**

- **Work it out from a past promo:** unit lift ÷ discount. If 20% off sold 60% more units, use `3.0`.
- **No history yet?** Start with 1.0 to 2.0 for everyday staples and 3.0 to 4.5 for snacks and drinks, then test a higher and a lower number.
- **Some products should never be discounted.** A discount only pays off when elasticity is above 1 ÷ margin. A product with a 50% margin needs more than 2.0.

**Compare and share**

- **Save before you change things.** "Save your promo" and "Save mix" on the optimizer tab put runs side by side. They stay in your browser and are added to both exports.
- **Filter first, then export.** Both files cover only the retailer you picked.
- **Keep testing in Excel.** Change the two yellow cells on the Summary tab, and the results and charts recalculate.
- **Coming from Excel, Power BI or Python?** Turn on "Explain This Stack" at the top of the page. It explains how the app is built in those terms.

## Use your own data

1. Select **Import CSV**, then **Download CSV template**.
2. Fill in one row for each product at each retailer.
3. Drop the file in. Check what was cleaned or skipped, then load it.

```csv
sku_id,sku_name,category,retailer,base_price,unit_cost,baseline_weekly_units,lift_multiplier
SKU-401,Sparkling Citrus 12pk,Beverages,Walmart,6.99,2.85,3800,3.4
SKU-402,Sea Salt Almonds 16oz,Snacks,Target,8.49,3.90,2100,2.9
```

| Column | What to enter | Example |
| --- | --- | --- |
| `sku_id` | Product code. The same code can appear once per retailer | `SKU-401` |
| `sku_name` | Product name | `Sparkling Citrus 12pk` |
| `category` | Product category | `Beverages` |
| `retailer` | Any retailer name | `Walmart` |
| `base_price` | Everyday shelf price | `$6.99` or `6.99` |
| `unit_cost` | Cost of one unit | `$2.85` or `2.85` |
| `baseline_weekly_units` | Units sold in a normal week with no promo | `3,800` or `3800` |
| `lift_multiplier` | Price elasticity | `3.4` or `3.4x` |
| `planned_discount_pct` | Optional. Your planned discount, for reference | `15` |

Columns can be in any order. Your file is read in your browser tab and is never uploaded.

<img src="images/import-check.png" width="640" alt="The import window listing one skipped row, one replaced row and the cleaning that was applied" />

<details>
<summary><strong>What the import cleans, skips and flags</strong></summary>

- **Cleans** `$`, thousands commas, `%`, a trailing `x`, blank rows, extra spaces, and category or retailer names in all capitals or all lowercase.
- **Replaces** a row only when the product code and the retailer both repeat. The latest row is kept, and each replacement is listed.
- **Skips** rows it can't use and gives their Excel row number. Examples are decimal commas (`6,49`) and codes that Excel has shortened (`1.23457E+11`).
- **Flags** values worth a second look, such as a unit cost at or above the price, an elasticity above 10, or an 11-digit code that may have lost its leading zero.
- **Stops** if a quotation mark is never closed, or if the file uses semicolons or tabs.

</details>

**To load an exported report back in,** open its **Raw data** tab in Excel, choose **File > Save As > CSV UTF-8**, and import that file.

## Exports

**Excel report:** seven tabs with live formulas and two charts on the Summary tab. The Raw data tab is one plain table, ready for PivotTables, Power BI or pandas.

![The Summary tab of the Excel report, with two yellow input cells, the weekly result and two charts](images/excel-report.png)

**PowerPoint deck:** seven slides covering the headline numbers, retailers, each product, the optimizer and the quick scenarios. Saved scenarios add an eighth. The charts can be edited in PowerPoint.

![Two slides from the PowerPoint deck: headline numbers with a profit bridge, and the weekly profit of each SKU](images/powerpoint-deck.png)

## How the math works

```text
Lift %                 = Discount % × Elasticity
Promo units            = Everyday units × (1 + Lift %), rounded
Promo price            = Everyday price × (1 − Discount %)
Gross profit           = Promo units × (Promo price − Unit cost)
Net incremental profit = Extra gross profit − Trade spend

Price discount cost    = Promo units × (Everyday price − Promo price)
ROI on total cost      = Net incremental profit ÷ (Price discount cost + Trade spend)
Break-even discount    = Margin % − 1 ÷ Elasticity
```

The optimizer tries every whole-number discount for each product and keeps the most profitable one inside your limits. The app uses fixed formulas and no AI model, so the same inputs always give the same answer.

**What the model leaves out.** Use it to compare options, not as a sales forecast.

- Lift rises in a straight line. Real shoppers often respond less and less as discounts get deeper.
- Trade spend is a cost only. A display or feature ad doesn't add lift by itself.
- It looks at one week, so it doesn't count shoppers stocking up, switching from your other products, or competitors reacting.
- The brand pays for the whole price cut. Retailer margin isn't modeled.

## Run it on your computer

You only need this if you want to change the code. Otherwise, use the [live simulator](https://cpg-promo-lift-margin-simulator.ai.studio).

You need [Node.js](https://nodejs.org/) 22.18 or later.

```bash
git clone https://github.com/tookhan1/Promo-Lift-Simulator.git
cd Promo-Lift-Simulator
npm install
npm run dev
```

Then open `http://localhost:3000`. Press `Ctrl + C` in the terminal to stop it.

There is no database and no API key. You can ignore `.env.example`, which comes from Google AI Studio, where the live version is hosted.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app and reloads it as you edit |
| `npm test` | Checks the types and runs all the tests |
| `npm run build` | Makes the finished website in `dist/` |

## Make it your own

| To change | Edit |
| --- | --- |
| The sample products | `SAMPLE_SKUS` in `src/data/skus.ts` |
| The starting discount and trade spend | `DEFAULT_DISCOUNT_PCT` and `DEFAULT_TRADE_SPEND` in `src/data/skus.ts` |
| The quick scenarios | `SIMULATION_PRESETS` in `src/data/skus.ts` |
| The optimizer's preset limits | `CONSTRAINT_PRESETS` in `src/utils/optimizer.ts` |
| The formulas | `src/utils/promoMath.ts`, and the matching Excel formulas in `src/utils/exportWorkbook.ts` |
| The colors | `src/index.css`, and `src/utils/deckTheme.ts` for the PowerPoint deck |

Run `npm test` after a change. The tests check that the app and the Excel report still agree.

<details>
<summary><strong>Connect it to live data</strong></summary>

The app reads its sample products from a file. `server.ts` is a small example server showing where a real source, such as a SQL database, would go.

1. In `server.ts`, replace `SAMPLE_SKUS` with a query that returns the same fields.
2. In `src/App.tsx`, load that data when the page opens. Add this right after the `handleImportSkus` function:

   ```tsx
   useEffect(() => {
     fetch('/api/skus')
       .then((res) => res.json())
       .then((data) => handleImportSkus(data.skus, 'Live data'));
   }, []);
   ```

3. Start the app with `npx tsx server.ts` in place of `npm run dev`.

The example server has no sign-in. Add one before you put real company data behind it.

</details>

<details>
<summary><strong>Put your own copy online</strong></summary>

Run `npm run build` and upload the `dist/` folder to any static web host.

GitHub Pages serves a project from a sub-folder, so include your repository name when you build:

```bash
npm run build -- --base=/Your-Repo-Name/
```

</details>

<details>
<summary><strong>Project layout</strong></summary>

```text
src/App.tsx              The page: inputs, results and exports
src/components/          Charts, tables, shelf tag, import window and optimizer tab
src/data/skus.ts         Sample products, starting values and quick scenarios
src/utils/promoMath.ts   Every formula the app uses
src/utils/optimizer.ts   Finds the best discount for each SKU
src/utils/csvIngest.ts   Checks and cleans imported files
src/utils/export*.ts     The Excel report and PowerPoint deck
server.ts                Example server for live data (optional)
tests/                   Formulas, imports, exports, optimizer and colors
```

</details>

**Built with** React 19, TypeScript, Tailwind CSS, Vite, PptxGenJS and JSZip.

## Related projects

- [Retail QBR Builder](https://github.com/tookhan1/Retail-QBR-Builder): turns three retail CSVs into a checked business review
- [CPG Market Pulse](https://github.com/tookhan1/CPG-Market-Pulse): a daily dashboard of retail industry news
- [All projects](https://tookhan1.github.io/AnalyticsPortfolio/): my analytics portfolio

## License

[MIT](LICENSE). You're welcome to use it, change it and share it.
