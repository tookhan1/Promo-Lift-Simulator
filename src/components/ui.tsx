/**
 * Small shared building blocks, so every button, slider and comparison table
 * looks and behaves the same (like cell styles reused across a workbook).
 */

import { type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';

const BUTTON_STYLES = {
  primary: 'bg-ink text-white border-ink hover:bg-ink/90',
  secondary: 'bg-white text-ink border-steel/60 hover:border-ink hover:bg-rail',
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_STYLES;
}

export function Button({ variant = 'secondary', className = '', ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 min-h-10 px-4 rounded-md border text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed disabled:bg-transparent disabled:text-steel/70 disabled:border-line ${BUTTON_STYLES[variant]} ${className}`}
      {...props}
    />
  );
}

interface RangeFieldProps {
  id: string;
  label: string;
  value: number;
  max: number;
  step?: number;
  /** Turns the number into display text, e.g. 15 -> "15%" */
  format: (value: number) => string;
  onChange: (value: number) => void;
  /** Read out by screen readers instead of the bare number */
  valueText?: string;
  help?: ReactNode;
}

export function RangeField({
  id,
  label,
  value,
  max,
  step = 1,
  format,
  onChange,
  valueText,
  help,
}: RangeFieldProps) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-[15px] font-semibold">
          {label}
        </label>
        <span className="text-2xl font-bold font-stretch-75% leading-none">{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText ?? format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range"
        style={{ '--fill': `${(value / max) * 100}%` } as CSSProperties}
      />
      <div className="-mt-1.5 flex justify-between text-[13px] text-steel tabular-nums">
        <span>{format(0)}</span>
        <span>{format(max)}</span>
      </div>
      {help && <div className="mt-1.5 text-[13px] leading-snug text-steel">{help}</div>}
    </div>
  );
}

export interface PresetOption {
  id: string;
  label: string;
  detail: string;
  title: string;
  isActive: boolean;
  onSelect: () => void;
}

interface PresetListProps {
  label: string;
  options: PresetOption[];
  /** Optional control on the right of the label */
  action?: ReactNode;
}

/** One-click settings, listed so names and values line up in two columns */
export function PresetList({ label, options, action }: PresetListProps) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold">{label}</span>
        {action}
      </div>
      <div className="-mx-2.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            title={option.title}
            aria-pressed={option.isActive}
            onClick={option.onSelect}
            className={`flex w-full min-h-9 items-center justify-between gap-3 rounded-md px-2.5 text-left text-sm transition-colors cursor-pointer ${
              option.isActive ? 'bg-ink text-white font-semibold' : 'hover:bg-white'
            }`}
          >
            <span>{option.label}</span>
            <span className={`tabular-nums ${option.isActive ? 'text-white' : 'text-steel'}`}>
              {option.detail}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

interface RetailerPickerProps {
  retailers: string[];
  selected: string;
  onSelect: (retailer: string) => void;
}

/** Buttons for a few retailers, a dropdown once there are more than four */
export function RetailerPicker({ retailers, selected, onSelect }: RetailerPickerProps) {
  if (retailers.length > 4) {
    return (
      <div>
        <label htmlFor="retailer-select" className="mb-1.5 block text-[15px] font-semibold">
          Retailer
        </label>
        <select
          id="retailer-select"
          value={selected}
          onChange={(e) => onSelect(e.target.value)}
          className="h-10 w-full rounded-md border border-steel/60 bg-white px-3 text-sm cursor-pointer"
        >
          <option value="All">All {retailers.length} retailers</option>
          {retailers.map((retailer) => (
            <option key={retailer} value={retailer}>
              {retailer}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div role="group" aria-label="Retailer">
      <div className="mb-1.5 text-[15px] font-semibold">Retailer</div>
      <div className="flex flex-wrap gap-1.5">
        {['All', ...retailers].map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={selected === option}
            onClick={() => onSelect(option)}
            className={`min-h-9 max-w-full truncate rounded-md border px-3 text-sm font-medium transition-colors cursor-pointer ${
              selected === option
                ? 'border-ink bg-ink text-white'
                : 'border-steel/60 bg-white hover:border-ink'
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface CompareRow {
  label: string;
  before: string;
  after: string;
  change: string;
  /** Whether the change is better, worse, or neither. Neutral stays uncoloured */
  tone?: 'gain' | 'loss' | 'neutral';
}

interface CompareTableProps {
  beforeLabel: string;
  afterLabel: string;
  rows: CompareRow[];
}

/** Before / after / change: the same three columns wherever two options are compared */
export function CompareTable({ beforeLabel, afterLabel, rows }: CompareTableProps) {
  return (
    <table className="w-full border-collapse text-[15px]">
      <thead>
        <tr className="border-b-2 border-ink text-sm">
          <td />
          <th scope="col" className="py-2 pl-3 text-right font-medium text-steel">
            {beforeLabel}
          </th>
          <th scope="col" className="py-2 pl-3 text-right font-semibold">
            {afterLabel}
          </th>
          <th scope="col" className="py-2 pl-3 text-right font-medium text-steel">
            Change
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className="border-b border-line last:border-b-0">
            <th scope="row" className="py-2.5 text-left font-normal leading-snug">
              {row.label}
            </th>
            <td className="py-2.5 pl-3 text-right tabular-nums text-steel">{row.before}</td>
            <td className="py-2.5 pl-3 text-right font-semibold tabular-nums">{row.after}</td>
            <td
              className={`py-2.5 pl-3 text-right tabular-nums ${
                row.tone === 'gain' ? 'text-gain' : row.tone === 'loss' ? 'text-loss' : 'text-ink'
              }`}
            >
              {row.change}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Title, one line of context, and optional controls on the right */
export function SectionHeading({
  title,
  children,
  aside,
}: {
  title: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="max-w-[68ch]">
        <h3 className="text-xl font-bold leading-tight">{title}</h3>
        {children && <p className="mt-1.5 text-[15px] leading-snug text-steel">{children}</p>}
      </div>
      {aside}
    </div>
  );
}
