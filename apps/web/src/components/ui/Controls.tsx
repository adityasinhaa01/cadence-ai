import React from 'react';
import { Check, Loader2, Minus } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  type = 'button',
  style,
  ...rest
}: ButtonProps) {
  const sizeClass =
    size === 'sm'
      ? 'min-h-[36px] md:min-h-[30px] px-2.5 text-[12px]'
      : size === 'lg'
        ? 'min-h-[48px] md:min-h-[40px] px-4 text-[13px]'
        : 'min-h-[44px] md:min-h-[36px] px-3 text-[13px]';

  const variantClass =
    variant === 'primary'
      ? 'text-white border-transparent shadow-2xs hover:opacity-95'
      : variant === 'danger'
        ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/15'
        : variant === 'ghost'
          ? 'bg-transparent text-zinc-600 dark:text-zinc-300 border-transparent hover:bg-stone-100 dark:hover:bg-zinc-800/80'
          : 'bg-white dark:bg-[#1a1a1d] text-zinc-800 dark:text-zinc-100 border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-800';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] border font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${sizeClass} ${variantClass} ${className}`}
      style={
        variant === 'primary'
          ? { backgroundColor: 'var(--accent-color)', ...style }
          : style
      }
      {...rest}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
}

export function IconButton({
  label,
  className = '',
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center min-w-[48px] min-h-[48px] md:min-w-[34px] md:min-h-[34px] rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1a1a1d] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function Input({ className = '', ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={`w-full min-h-[44px] md:min-h-[36px] px-3 py-2 rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141416] text-[13px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500/60 transition-colors ${className}`}
      {...rest}
    />
  );
});

interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  className?: string;
}

export function Checkbox({
  checked,
  indeterminate = false,
  disabled = false,
  onChange,
  label,
  className = '',
}: CheckboxProps) {
  return (
    <label
      className={`inline-flex items-center gap-2.5 min-h-[44px] md:min-h-[28px] select-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={indeterminate ? 'mixed' : checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`w-5 h-5 shrink-0 rounded-[6px] border flex items-center justify-center transition-colors ${
          checked || indeterminate
            ? 'border-transparent text-white'
            : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#141416]'
        }`}
        style={
          checked || indeterminate ? { backgroundColor: 'var(--accent-color)' } : undefined
        }
      >
        {indeterminate ? (
          <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
        ) : checked ? (
          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
        ) : null}
      </button>
      {label && (
        <span className="text-[13px] text-zinc-700 dark:text-zinc-200">{label}</span>
      )}
    </label>
  );
}

interface RadioProps {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: React.ReactNode;
  className?: string;
}

export function Radio({ checked, disabled = false, onChange, label, className = '' }: RadioProps) {
  return (
    <label
      className={`inline-flex items-center gap-2.5 min-h-[44px] md:min-h-[28px] select-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      <button
        type="button"
        role="radio"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange()}
        className={`w-5 h-5 shrink-0 rounded-full border flex items-center justify-center transition-colors ${
          checked
            ? 'border-emerald-500'
            : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#141416]'
        }`}
        style={checked ? { borderColor: 'var(--accent-color)' } : undefined}
      >
        {checked && (
          <span
            className="w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: 'var(--accent-color)' }}
          />
        )}
      </button>
      <span className="text-[13px] text-zinc-700 dark:text-zinc-200">{label}</span>
    </label>
  );
}

interface SwitchProps {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  className?: string;
}

export function Switch({
  checked,
  disabled = false,
  onChange,
  label,
  className = '',
}: SwitchProps) {
  return (
    <label
      className={`inline-flex items-center justify-between gap-3 min-h-[44px] md:min-h-[32px] select-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      {label && <span className="text-[13px] text-zinc-700 dark:text-zinc-200">{label}</span>}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative w-10 h-6 shrink-0 rounded-full transition-colors ${
          checked ? '' : 'bg-stone-300 dark:bg-zinc-700'
        }`}
        style={checked ? { backgroundColor: 'var(--accent-color)' } : undefined}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}

interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  className = '',
}: {
  value: T;
  options: SegmentedControlOption<T>[];
  onChange: (val: T) => void;
  className?: string;
}) {
  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-stone-100/80 dark:bg-[#111113] overflow-x-auto max-w-full ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`min-h-[38px] md:min-h-[30px] px-2.5 rounded-[6px] text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              active
                ? 'bg-white dark:bg-[#1e1e22] text-zinc-900 dark:text-zinc-100 shadow-2xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function LoadingIndicator({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="inline-flex items-center gap-2 text-[12px] text-zinc-500 dark:text-zinc-400">
      <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent-color)' }} />
      <span>{label}</span>
    </div>
  );
}

export function Tooltip({
  content,
  children,
}: {
  content: string;
  children: React.ReactNode;
}) {
  return (
    <span className="relative group inline-flex items-center" title={content}>
      {children}
    </span>
  );
}

export function Toast({
  message,
  variant = 'info',
}: {
  message: string;
  variant?: 'info' | 'success' | 'error';
}) {
  const colorCls =
    variant === 'error'
      ? 'border-rose-500/40 text-rose-600 dark:text-rose-400'
      : variant === 'success'
        ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
        : 'border-stone-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-100';

  return (
    <div
      className={`px-3.5 py-2.5 rounded-[8px] border bg-white dark:bg-[#161618] shadow-lg text-[12px] font-medium ${colorCls}`}
      role="status"
    >
      {message}
    </div>
  );
}
