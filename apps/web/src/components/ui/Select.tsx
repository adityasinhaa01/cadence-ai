import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { MOTION_VARIANTS } from '../../lib/motion';
import { BottomSheet, useIsMobileViewport } from './Overlay';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  label?: string;
  searchable?: boolean;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

export function Select({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  label,
  searchable,
  disabled = false,
  className = '',
  size = 'md',
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const isMobile = useIsMobileViewport();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const selectedOption = options.find((o) => o.value === value);
  const showSearch = searchable ?? options.length > 8;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const updateMenuPosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 220 && rect.top > spaceBelow;
    const width = Math.max(rect.width, 170);
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - width - 8));
    setMenuPos({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width,
      openUp,
    });
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    updateMenuPosition();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updateMenuPosition();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, isMobile, updateMenuPosition]);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    setQuery('');
  };

  const triggerHeight =
    size === 'sm' ? 'min-h-[38px] md:min-h-[30px]' : 'min-h-[44px] md:min-h-[36px]';

  const listContent = (
    <div className="space-y-1">
      {showSearch && (
        <div className="relative mb-2">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search options..."
            className="w-full min-h-[40px] md:min-h-[32px] pl-8 pr-2.5 rounded-[6px] border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#111113] text-[12px] text-zinc-900 dark:text-zinc-100 focus:outline-none"
          />
        </div>
      )}
      {filtered.length === 0 ? (
        <div className="py-3 text-center text-[12px] text-zinc-500">No matching options</div>
      ) : (
        filtered.map((opt) => {
          const isSelected = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={opt.disabled}
              onClick={() => !opt.disabled && handleSelect(opt.value)}
              className={`w-full flex items-center justify-between gap-2 px-3 min-h-[44px] md:min-h-[32px] rounded-[6px] text-left text-[13px] md:text-[12px] transition-colors cursor-pointer disabled:opacity-40 ${
                isSelected
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800/80'
              }`}
            >
              <span className="truncate">{opt.label}</span>
              {isSelected && (
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-color)' }} />
              )}
            </button>
          );
        })
      )}
    </div>
  );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label || placeholder}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`w-full ${triggerHeight} px-2.5 rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141416] text-[13px] md:text-[12px] text-zinc-900 dark:text-zinc-100 flex items-center justify-between gap-2 hover:border-stone-300 dark:hover:border-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 transition-colors cursor-pointer disabled:opacity-50`}
      >
        <span className={`truncate ${!selectedOption ? 'text-zinc-400 dark:text-zinc-500' : ''}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
      </button>

      {isMobile && (
        <BottomSheet open={open} onClose={() => setOpen(false)} title={label || placeholder}>
          {listContent}
        </BottomSheet>
      )}

      {!isMobile && (() => {
        const menuNode = (
          <AnimatePresence>
            {open && menuPos && (
              <motion.div
                ref={menuRef}
                role="listbox"
                initial={MOTION_VARIANTS.popover.initial}
                animate={MOTION_VARIANTS.popover.animate}
                exit={MOTION_VARIANTS.popover.exit}
                transition={MOTION_VARIANTS.popover.transition}
                style={{
                  position: 'fixed',
                  top: menuPos.openUp ? undefined : menuPos.top,
                  bottom: menuPos.openUp ? window.innerHeight - menuPos.top : undefined,
                  left: menuPos.left,
                  width: menuPos.width,
                  transformOrigin: menuPos.openUp ? 'bottom left' : 'top left',
                }}
                className="z-[95] max-h-60 overflow-y-auto rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#161618] shadow-xl p-1"
              >
                {listContent}
              </motion.div>
            )}
          </AnimatePresence>
        );
        return typeof document !== 'undefined'
          ? createPortal(menuNode, document.body)
          : menuNode;
      })()}
    </div>
  );
}
