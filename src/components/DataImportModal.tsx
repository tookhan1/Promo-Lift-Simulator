/**
 * ============================================================================
 * DATA INGEST MODAL: src/components/DataImportModal.tsx
 * ============================================================================
 * Allows clients or analysts to upload their own `.csv` file with strict
 * required headers, automatically cleans formatting quirks ($ , % x, blank
 * lines, duplicate SKU IDs), previews the cleaning report, and loads the
 * cleaned dataset straight into the simulator — 100% client-side.
 */

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { skuRowKey, type SKU } from '../data/skus.ts';
import {
  buildCsvTemplate,
  OPTIONAL_CSV_HEADERS,
  parseAndCleanSkuCsv,
  REQUIRED_CSV_HEADERS,
  type CsvImportReport,
} from '../utils/csvIngest.ts';
import { downloadCsvFile, formatCurrency, formatInteger } from '../utils/promoMath.ts';

interface DataImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with validated, cleaned SKUs when user clicks "Load into Simulator" */
  onImportSkus: (skus: SKU[], sourceFileName: string) => void;
  /** True when user is currently viewing uploaded custom CSV data */
  isUsingCustomData: boolean;
  /** Restores the 6 built-in synthetic sample SKUs */
  onRestoreSampleData: () => void;
}

const SCHEMA_HELP: Array<{ col: string; required: boolean; example: string }> = [
  { col: 'sku_id', required: true, example: 'SKU-401' },
  { col: 'sku_name', required: true, example: 'Sparkling Citrus 12pk' },
  { col: 'category', required: true, example: 'Beverages' },
  { col: 'retailer', required: true, example: 'Walmart' },
  { col: 'base_price', required: true, example: '$6.99 or 6.99' },
  { col: 'unit_cost', required: true, example: '$2.85 or 2.85' },
  { col: 'baseline_weekly_units', required: true, example: '3,800 or 3800' },
  { col: 'lift_multiplier', required: true, example: '3.4 or 3.4x' },
  { col: 'planned_discount_pct', required: false, example: '15 (defaults to 15)' },
];

export function DataImportModal({
  isOpen,
  onClose,
  onImportSkus,
  isUsingCustomData,
  onRestoreSampleData,
}: DataImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [report, setReport] = useState<CsvImportReport | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Close cleanly on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const processFile = async (file: File) => {
    setSelectedFileName(file.name);
    const text = await file.text();
    const parsed = parseAndCleanSkuCsv(text);
    setReport(parsed);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    // Reset input so re-uploading the same edited file still triggers onChange
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDownloadTemplate = () => {
    downloadCsvFile(buildCsvTemplate(), 'cpg-promo-upload-template.csv');
  };

  const handleConfirmImport = () => {
    if (!report || report.fatalErrors.length > 0 || report.skus.length === 0) return;
    onImportSkus(report.skus, selectedFileName || 'uploaded-data.csv');
    setReport(null);
    setSelectedFileName('');
    onClose();
  };

  const handleClearUpload = () => {
    setReport(null);
    setSelectedFileName('');
  };

  const canImport = Boolean(
    report && report.fatalErrors.length === 0 && report.skus.length > 0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-csv-title"
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal surface */}
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-sm px-6 py-4 border-b border-slate-800 flex items-start justify-between gap-4">
          <div>
            <h2
              id="import-csv-title"
              className="text-lg font-semibold tracking-tight text-slate-100"
            >
              Import SKU CSV
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Upload a SKU file to check it, clean Excel formatting, and run simulations
              locally in your browser. Use synthetic or public data only.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Import CSV dialog"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-sm">
          {/* Drag-and-drop / File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            role="button"
            tabIndex={0}
            className={`rounded-xl border border-dashed p-6 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-sky-400 bg-sky-500/10'
                : 'border-slate-700 bg-slate-950/60 hover:border-slate-500 hover:bg-slate-950'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload
              className="w-6 h-6 text-sky-400 mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-slate-200">
              {selectedFileName
                ? `Selected: ${selectedFileName}`
                : 'Drop a CSV file here or click to browse'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Auto-cleans $, thousands commas, %, blank rows, and casing. If a SKU repeats at
              the same retailer, the latest row is kept. Files never leave your browser.
            </p>
          </div>

          {/* Validation & Cleaning Report */}
          {report && (
            <div className="space-y-3" aria-live="polite">
              {/* Fatal Schema Errors */}
              {report.fatalErrors.length > 0 && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 space-y-1.5">
                  <div className="flex items-center gap-2 font-medium text-rose-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Cannot import file yet</span>
                  </div>
                  {report.fatalErrors.map((err) => (
                    <p key={err} className="leading-relaxed">
                      {err}
                    </p>
                  ))}
                </div>
              )}

              {/* Ready Summary */}
              {canImport && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Read <strong>{report.totalRowsRead}</strong>{' '}
                      {report.totalRowsRead === 1 ? 'row' : 'rows'}:{' '}
                      <strong>{report.skus.length}</strong> ready to load,{' '}
                      <strong>{report.rowWarnings.length}</strong> skipped,{' '}
                      <strong>{report.replacedRows.length}</strong> replaced.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearUpload}
                    className="text-slate-300 hover:text-white underline cursor-pointer shrink-0"
                  >
                    Clear
                  </button>
                </div>
              )}

              {/* Anything that lost or may distort data comes before routine cleaning */}
              {[
                { title: 'Skipped rows', items: report.rowWarnings },
                { title: 'Replaced rows (same SKU and retailer)', items: report.replacedRows },
                { title: 'Loaded, but please check', items: report.valueWarnings },
              ].map(
                (group) =>
                  group.items.length > 0 && (
                    <div key={group.title} className="space-y-1">
                      <h3 className="text-xs font-medium text-amber-300">
                        {group.title} ({group.items.length})
                      </h3>
                      <ul className="text-xs text-amber-200/90 list-disc pl-5 space-y-1 max-h-28 overflow-y-auto">
                        {group.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )
              )}

              {/* Auto-Cleaning Log */}
              {report.cleaningActions.length > 0 && (
                <div className="space-y-1">
                  <h3 className="text-xs font-medium text-slate-300">
                    Automatic cleaning applied
                  </h3>
                  <ul className="text-xs text-slate-400 list-disc pl-5 space-y-1">
                    {report.cleaningActions.map((action) => (
                      <li key={action}>{action}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Compact Preview of Cleaned Rows */}
              {canImport && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>Preview (first {Math.min(report.skus.length, 5)} cleaned SKUs)</span>
                  </h3>
                  <div className="border border-slate-800 rounded-lg overflow-x-auto bg-slate-950/50">
                    <table className="w-full text-xs">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="text-left py-2 px-3 font-medium">SKU</th>
                          <th className="text-left py-2 px-3 font-medium">Retailer</th>
                          <th className="text-right py-2 px-3 font-medium">Base</th>
                          <th className="text-right py-2 px-3 font-medium">Cost</th>
                          <th className="text-right py-2 px-3 font-medium">Units</th>
                          <th className="text-right py-2 px-3 font-medium">Elasticity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {report.skus.slice(0, 5).map((sku) => (
                          <tr key={skuRowKey(sku)}>
                            <td className="py-1.5 px-3 text-slate-200 whitespace-nowrap">
                              {sku.name}
                            </td>
                            <td className="py-1.5 px-3 text-slate-400 whitespace-nowrap">
                              {sku.retailer}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-200">
                              {formatCurrency(sku.basePrice, true)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-400">
                              {formatCurrency(sku.unitCost, true)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-300">
                              {formatInteger(sku.baselineWeeklyUnits)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-sky-300">
                              {sku.liftMultiplier.toFixed(1)}x
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Template + strict schema reference */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">
                Required CSV headers ({REQUIRED_CSV_HEADERS.length} required ·{' '}
                {OPTIONAL_CSV_HEADERS.length} optional)
              </span>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download CSV template</span>
              </button>
            </div>

            <div className="border border-slate-800 rounded-lg overflow-x-auto bg-slate-950/50">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="text-left font-medium py-2 px-3">Column Header</th>
                    <th className="text-left font-medium py-2 px-3">Requirement</th>
                    <th className="text-left font-medium py-2 px-3">Accepted Example</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {SCHEMA_HELP.map((item) => (
                    <tr key={item.col}>
                      <td className="py-1.5 px-3 font-mono text-sky-300 whitespace-nowrap">
                        {item.col}
                      </td>
                      <td className="py-1.5 px-3 text-slate-400 whitespace-nowrap">
                        {item.required ? 'Required' : 'Optional'}
                      </td>
                      <td className="py-1.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                        {item.example}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="sticky bottom-0 bg-slate-900/95 backdrop-blur-sm px-6 py-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            {isUsingCustomData && (
              <button
                type="button"
                onClick={() => {
                  onRestoreSampleData();
                  setReport(null);
                  setSelectedFileName('');
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restore sample data</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canImport}
              onClick={handleConfirmImport}
              className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                canImport
                  ? 'bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              Load into Simulator
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
