/**
 * ============================================================================
 * EDUCATIONAL DRAWER: src/components/StackExplainerDrawer.tsx
 * ============================================================================
 * Triggered by the "Explain This Stack" toggle switch in the header.
 * Written in plain English using Excel, Power BI, and Python/pandas analogies
 * so a BI analyst learning React for the first time can map every file to a
 * mental model they already know.
 */

import { useEffect } from 'react';
import { ArrowRight, Database, FileCode2, Layers, Server, X } from 'lucide-react';

interface StackExplainerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const ARCHITECTURE_LAYERS = [
  {
    icon: Database,
    file: 'src/data/skus.ts',
    role: 'Data Layer (Mock Dataset)',
    analogy: 'Like your "raw_data" Excel tab or a CSV loaded into pandas.',
    detail:
      'Stores the 6 synthetic CPG SKUs across Walmart, Target, and Kroger. The TypeScript `SKU` interface works like column dtypes in pandas—catching typos before the app even runs.',
  },
  {
    icon: FileCode2,
    file: 'src/utils/promoMath.ts',
    role: 'Formula / Calculation Engine',
    analogy: 'Like Excel formula columns or a pure Python helper module.',
    detail:
      'Contains pure functions (`calculateSkuRow`, `summarizePortfolio`, `groupByRetailer`, and `buildSimulationCsv`) with zero UI code. Easy to audit or reuse in Python/Node.',
  },
  {
    icon: Database,
    file: 'src/utils/csvIngest.ts',
    role: 'CSV Upload & Auto-Cleaner',
    analogy: 'Like Power Query or a pandas data-cleaning script.',
    detail:
      'Enforces the required CSV column headers, strips `$`, commas, `%`, and blank rows, replaces repeated SKU + retailer rows with the latest one, and flags bad or suspicious rows before loading into the simulator.',
  },
  {
    icon: Layers,
    file: 'src/App.tsx',
    role: 'State & Orchestration',
    analogy: 'Like Excel input cells + automatic workbook recalculation.',
    detail:
      'Holds the live state via React `useState` (Promo Discount %, Trade Spend, active Retailer filter, and this drawer toggle). `useMemo` acts like cached formulas that only recalculate when an input changes.',
  },
  {
    icon: Server,
    file: 'server.ts (Node.js / Express)',
    role: 'Optional Backend Route',
    analogy: 'Like a Python FastAPI / Flask server sitting in front of SQL.',
    detail:
      'Right now, everything runs 100% offline in your browser with zero API calls. When you want live POS data later, replace the direct import in `App.tsx` with `fetch("/api/skus")` pointing at `server.ts`.',
  },
];

const ANALOGY_ROWS = [
  { bi: 'Input cell (blue font)', react: 'useState(15)' },
  { bi: 'Cached formula cell', react: 'useMemo(() => ..., [deps])' },
  { bi: 'Chart / Table visual', react: 'Component (e.g. <SkuTable />)' },
  { bi: 'Passing sheet cell to chart', react: 'Props (<Chart data={...} />)' },
  { bi: 'pandas df.groupby()', react: 'array.filter().reduce()' },
  { bi: 'Flask / FastAPI endpoint', react: 'app.get("/api/skus", ...)' },
];

export function StackExplainerDrawer({ isOpen, onClose }: StackExplainerDrawerProps) {
  // Close drawer cleanly when the user presses the Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stack-explainer-title"
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right-hand slide-over panel */}
      <aside className="relative z-10 w-full max-w-lg bg-slate-900 border-l border-slate-800 h-full overflow-y-auto flex flex-col shadow-2xl">
        {/* Drawer header */}
        <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-sm px-6 py-5 border-b border-slate-800 flex items-start justify-between gap-4">
          <div>
            <h2
              id="stack-explainer-title"
              className="text-lg font-semibold tracking-tight text-slate-100"
            >
              Explain This Stack
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              How this React + Node.js simulator maps to Excel, Power BI, and Python.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Explain This Stack drawer"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer body */}
        <div className="p-6 space-y-7 text-sm">
          {/* Plain-English Data Flow */}
          <section>
            <h3 className="text-xs font-semibold text-slate-300 mb-3">
              How data flows on every slider drag
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-200 bg-slate-950/70 border border-slate-800 rounded-lg p-3.5">
              <span>Slider</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span className="text-sky-300">useState</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>promoMath.ts</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span className="text-emerald-400">KPIs / Chart / Table</span>
            </div>
            <p className="text-xs text-slate-400 mt-2.5 leading-relaxed">
              Just like changing one input cell in Excel triggers formulas and charts to
              refresh automatically, updating React state re-renders the KPIs, chart, and
              SKU table in under a millisecond—completely client-side.
            </p>
          </section>

          {/* File-by-file map */}
          <section className="space-y-4">
            <h3 className="text-xs font-semibold text-slate-300">
              Which file handles what
            </h3>

            <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/40">
              {ARCHITECTURE_LAYERS.map((layer) => {
                const Icon = layer.icon;
                return (
                  <div key={layer.file} className="p-4 flex gap-3.5">
                    <div className="mt-0.5 text-sky-400 shrink-0">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <code className="text-xs font-mono text-sky-300">
                          {layer.file}
                        </code>
                        <span className="text-xs text-slate-500">·</span>
                        <span className="text-xs font-medium text-slate-200">
                          {layer.role}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1.5 font-medium">
                        {layer.analogy}
                      </p>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        {layer.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Quick Excel / Python -> React cheat sheet */}
          <section>
            <h3 className="text-xs font-semibold text-slate-300 mb-3">
              Excel &amp; Python to React cheat sheet
            </h3>
            <div className="border border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-950/80 border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="text-left font-medium py-2.5 px-3.5">
                      Excel / Python concept
                    </th>
                    <th className="text-left font-medium py-2.5 px-3.5">
                      React / Node equivalent
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {ANALOGY_ROWS.map((row) => (
                    <tr key={row.bi} className="bg-slate-950/30">
                      <td className="py-2.5 px-3.5 text-slate-300">{row.bi}</td>
                      <td className="py-2.5 px-3.5 font-mono text-sky-300">
                        {row.react}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Minimal Node.js route preview */}
          <section>
            <h3 className="text-xs font-semibold text-slate-300 mb-2">
              Where Node.js connects later (<code className="font-mono text-sky-300">server.ts</code>)
            </h3>
            <pre className="text-[11px] leading-relaxed font-mono text-slate-300 bg-slate-950 border border-slate-800 rounded-lg p-3.5 overflow-x-auto">
{`app.get('/api/skus', (req, res) => {
  // Replace SAMPLE_SKUS with a SQL / Snowflake query later
  res.json({ skus: SAMPLE_SKUS });
});`}
            </pre>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              This demo skips the network call so it runs offline with zero API keys or
              server costs. Every number stays 100% synthetic inside your browser.
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
