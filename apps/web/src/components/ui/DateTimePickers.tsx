import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { MOTION_VARIANTS } from '../../lib/motion';
import { BottomSheet, useIsMobileViewport } from './Overlay';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function parseYmd(val: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return null;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

interface DatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  clearable?: boolean;
  className?: string;
}

export function DatePicker({
  value,
  onChange,
  label,
  placeholder = 'Select date',
  minDate,
  maxDate,
  clearable = false,
  className = '',
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobileViewport();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const initialDate = parseYmd(value) || new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  useEffect(() => {
    const parsed = parseYmd(value);
    if (parsed) {
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
    }
  }, [value]);

  useEffect(() => {
    if (!open || isMobile) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, isMobile]);

  const todayYmd = toYmd(new Date());

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const arr: Array<{ ymd: string; day: number } | null> = [];
    for (let i = 0; i < firstDay; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      arr.push({ ymd, day: d });
    }
    return arr;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const displayLabel = useMemo(() => {
    const parsed = parseYmd(value);
    if (!parsed) return placeholder;
    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [value, placeholder]);

  const calendarBody = (
    <div className="space-y-3 select-none">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Previous month"
          className="min-w-[40px] min-h-[40px] md:min-w-[30px] md:min-h-[30px] flex items-center justify-center rounded-[6px] border border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Next month"
          className="min-w-[40px] min-h-[40px] md:min-w-[30px] md:min-h-[30px] flex items-center justify-center rounded-[6px] border border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-[11px] font-medium text-zinc-400 py-1">
            {w}
          </div>
        ))}
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`empty-${idx}`} />;
          const disabled =
            Boolean(minDate && cell.ymd < minDate) || Boolean(maxDate && cell.ymd > maxDate);
          const isSelected = cell.ymd === value;
          const isToday = cell.ymd === todayYmd;
          return (
            <button
              key={cell.ymd}
              type="button"
              disabled={disabled}
              onClick={() => {
                onChange(cell.ymd);
                setOpen(false);
              }}
              className={`min-h-[40px] md:min-h-[32px] rounded-[6px] text-[12px] font-mono-num transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none ${
                isSelected
                  ? 'text-white font-semibold'
                  : isToday
                    ? 'border border-emerald-500/50 text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
              }`}
              style={isSelected ? { backgroundColor: 'var(--accent-color)' } : undefined}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => {
            onChange(todayYmd);
            setOpen(false);
          }}
          className="px-2.5 min-h-[36px] md:min-h-[28px] rounded-[6px] text-[12px] font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
        >
          Today
        </button>
        {clearable && value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
            className="px-2.5 min-h-[36px] md:min-h-[28px] rounded-[6px] text-[12px] text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label || placeholder}
        className="w-full min-h-[44px] md:min-h-[36px] px-2.5 rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141416] text-[13px] md:text-[12px] text-zinc-900 dark:text-zinc-100 flex items-center justify-between gap-2 hover:border-stone-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
      >
        <span className={`truncate font-mono-num ${!value ? 'text-zinc-400 font-sans' : ''}`}>
          {displayLabel}
        </span>
        <CalendarIcon className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
      </button>

      {isMobile && (
        <BottomSheet open={open} onClose={() => setOpen(false)} title={label || 'Select Date'}>
          {calendarBody}
        </BottomSheet>
      )}
      <AnimatePresence>
        {open && !isMobile && (
          <motion.div
            initial={MOTION_VARIANTS.popover.initial}
            animate={MOTION_VARIANTS.popover.animate}
            exit={MOTION_VARIANTS.popover.exit}
            transition={MOTION_VARIANTS.popover.transition}
            style={{ transformOrigin: 'top left' }}
            className="absolute z-50 left-0 mt-1 w-[280px] rounded-[10px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#161618] shadow-xl p-3"
          >
            {calendarBody}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface TimePickerProps {
  value: string; // HH:mm
  onChange: (value: string) => void;
  label?: string;
  use12Hour?: boolean;
  className?: string;
}

export function TimePicker({
  value,
  onChange,
  label,
  use12Hour = true,
  className = '',
}: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobileViewport();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [hh, mm] = useMemo(() => {
    const m = value.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return [9, 0];
    return [Math.min(23, Math.max(0, Number(m[1]))), Math.min(59, Math.max(0, Number(m[2])))];
  }, [value]);

  useEffect(() => {
    if (!open || isMobile) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, isMobile]);

  const setTime = (nextH: number, nextM: number) => {
    onChange(`${String(nextH).padStart(2, '0')}:${String(nextM).padStart(2, '0')}`);
  };

  const formatted = useMemo(() => {
    if (!use12Hour) return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    const period = hh >= 12 ? 'PM' : 'AM';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
  }, [hh, mm, use12Hour]);

  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;

  const pickerBody = (
    <div className="space-y-3">
      {use12Hour && (
        <div className="grid grid-cols-2 gap-1.5">
          {(['AM', 'PM'] as const).map((p) => {
            const active = period === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  const base = h12 === 12 ? 0 : h12;
                  setTime(p === 'PM' ? base + 12 : base, mm);
                }}
                className={`min-h-[40px] md:min-h-[32px] rounded-[6px] border text-[12px] font-semibold cursor-pointer ${
                  active
                    ? 'text-white border-transparent'
                    : 'border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
                style={active ? { backgroundColor: 'var(--accent-color)' } : undefined}
              >
                {p}
              </button>
            );
          })}
        </div>
      )}

      <div>
        <div className="text-[11px] font-medium text-zinc-400 mb-1">Hour</div>
        <div className="grid grid-cols-6 gap-1">
          {(use12Hour ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : Array.from({ length: 24 }, (_, i) => i)).map(
            (hr) => {
              const target24 = use12Hour
                ? period === 'PM'
                  ? (hr === 12 ? 12 : hr + 12)
                  : (hr === 12 ? 0 : hr)
                : hr;
              const active = target24 === hh;
              return (
                <button
                  key={hr}
                  type="button"
                  onClick={() => setTime(target24, mm)}
                  className={`min-h-[38px] md:min-h-[30px] rounded-[6px] text-[12px] font-mono-num cursor-pointer ${
                    active
                      ? 'text-white font-semibold'
                      : 'bg-stone-50 dark:bg-[#111113] text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                  style={active ? { backgroundColor: 'var(--accent-color)' } : undefined}
                >
                  {String(hr).padStart(2, '0')}
                </button>
              );
            },
          )}
        </div>
      </div>

      <div>
        <div className="text-[11px] font-medium text-zinc-400 mb-1">Minute</div>
        <div className="grid grid-cols-6 gap-1">
          {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((mVal) => {
            const active = mVal === mm;
            return (
              <button
                key={mVal}
                type="button"
                onClick={() => setTime(hh, mVal)}
                className={`min-h-[38px] md:min-h-[30px] rounded-[6px] text-[12px] font-mono-num cursor-pointer ${
                  active
                    ? 'text-white font-semibold'
                    : 'bg-stone-50 dark:bg-[#111113] text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
                style={active ? { backgroundColor: 'var(--accent-color)' } : undefined}
              >
                {String(mVal).padStart(2, '0')}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-3 min-h-[36px] md:min-h-[28px] rounded-[6px] text-[12px] font-medium text-white cursor-pointer"
          style={{ backgroundColor: 'var(--accent-color)' }}
        >
          Done
        </button>
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label || 'Select time'}
        className="w-full min-h-[44px] md:min-h-[36px] px-2.5 rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141416] text-[13px] md:text-[12px] text-zinc-900 dark:text-zinc-100 flex items-center justify-between gap-2 hover:border-stone-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
      >
        <span className="truncate font-mono-num">{formatted}</span>
        <Clock className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
      </button>

      {isMobile && (
        <BottomSheet open={open} onClose={() => setOpen(false)} title={label || 'Select Time'}>
          {pickerBody}
        </BottomSheet>
      )}
      <AnimatePresence>
        {open && !isMobile && (
          <motion.div
            initial={MOTION_VARIANTS.popover.initial}
            animate={MOTION_VARIANTS.popover.animate}
            exit={MOTION_VARIANTS.popover.exit}
            transition={MOTION_VARIANTS.popover.transition}
            style={{ transformOrigin: 'top left' }}
            className="absolute z-50 left-0 mt-1 w-[260px] rounded-[10px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#161618] shadow-xl p-3"
          >
            {pickerBody}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
}: {
  startDate: string;
  endDate: string;
  onChange: (range: { startDate: string; endDate: string }) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <DatePicker
        value={startDate}
        onChange={(v) => onChange({ startDate: v, endDate: endDate && v > endDate ? v : endDate })}
        label="Start Date"
        placeholder="Start date"
      />
      <DatePicker
        value={endDate}
        minDate={startDate || undefined}
        onChange={(v) => onChange({ startDate, endDate: v })}
        label="End Date"
        placeholder="End date"
      />
    </div>
  );
}

export function DateTimePicker({
  value, // YYYY-MM-DDTHH:mm
  onChange,
  label,
  clearable = false,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  clearable?: boolean;
  className?: string;
}) {
  const [datePart, timePart] = useMemo(() => {
    if (!value || !value.includes('T')) return ['', '09:00'];
    const [d, t] = value.split('T');
    return [d.slice(0, 10), t.slice(0, 5) || '09:00'];
  }, [value]);

  return (
    <div className={`grid grid-cols-[1fr_auto] gap-1.5 items-center ${className}`}>
      <div className="grid grid-cols-2 gap-1.5">
        <DatePicker
          value={datePart}
          label={label ? `${label} Date` : 'Date'}
          onChange={(d) => onChange(d ? `${d}T${timePart}` : '')}
        />
        <TimePicker
          value={timePart}
          label={label ? `${label} Time` : 'Time'}
          onChange={(t) => {
            const d = datePart || toYmd(new Date());
            onChange(`${d}T${t}`);
          }}
        />
      </div>
      {clearable && value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear date and time"
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-[8px] border border-stone-200 dark:border-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
