import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { MOTION_VARIANTS } from '../../lib/motion';

export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const prevOverflow = document.body.style.overflow;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouchAction;
    };
  }, [active]);
}

export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return isMobile;
}

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
  footer,
}: DialogProps) {
  const isMobile = useIsMobileViewport();
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const panelVariants = isMobile ? MOTION_VARIANTS.bottomSheet : MOTION_VARIANTS.dialogDesktop;

  const dialogNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="dialog-backdrop"
          initial={MOTION_VARIANTS.backdrop.initial}
          animate={MOTION_VARIANTS.backdrop.animate}
          exit={MOTION_VARIANTS.backdrop.exit}
          transition={MOTION_VARIANTS.backdrop.transition}
          className="fixed inset-0 z-[80] flex items-end md:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 md:p-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Dialog'}
        >
          <motion.div
            key="dialog-panel"
            initial={panelVariants.initial}
            animate={panelVariants.animate}
            exit={panelVariants.exit}
            transition={panelVariants.transition}
            className={`w-full ${maxWidthClass} max-h-[90svh] flex flex-col bg-white dark:bg-[#161618] border border-stone-200 dark:border-zinc-800 rounded-t-xl md:rounded-xl shadow-2xl overflow-hidden`}
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="md:hidden flex justify-center pt-2 pb-1 shrink-0">
              <span className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>
            {(title || subtitle) && (
              <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-stone-200 dark:border-zinc-800 shrink-0">
                <div className="min-w-0">
                  {title && (
                    <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {title}
                    </h3>
                  )}
                  {subtitle && (
                    <p className="text-[12px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close dialog"
                  className="shrink-0 min-w-[44px] min-h-[44px] md:min-w-[32px] md:min-h-[32px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 min-h-0">{children}</div>
            {footer && (
              <div className="px-4 py-3 border-t border-stone-200 dark:border-zinc-800 bg-stone-50/80 dark:bg-[#111113] shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(dialogNode, document.body) : dialogNode;
}

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const sheetNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="sheet-backdrop"
          initial={MOTION_VARIANTS.backdrop.initial}
          animate={MOTION_VARIANTS.backdrop.animate}
          exit={MOTION_VARIANTS.backdrop.exit}
          transition={MOTION_VARIANTS.backdrop.transition}
          className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-[2px]"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Sheet'}
        >
          <motion.div
            key="sheet-panel"
            initial={MOTION_VARIANTS.bottomSheet.initial}
            animate={MOTION_VARIANTS.bottomSheet.animate}
            exit={MOTION_VARIANTS.bottomSheet.exit}
            transition={MOTION_VARIANTS.bottomSheet.transition}
            className="w-full max-w-lg max-h-[85svh] flex flex-col bg-white dark:bg-[#161618] border-t border-x border-stone-200 dark:border-zinc-800 rounded-t-xl shadow-2xl overflow-hidden"
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>
            {title && (
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-stone-200 dark:border-zinc-800 shrink-0">
                <span className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
                  {title}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 min-h-0">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(sheetNode, document.body) : sheetNode;
}

interface DropdownMenuProps {
  trigger: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  align?: 'left' | 'right';
  children: React.ReactNode;
}

export function DropdownMenu({
  trigger,
  open,
  onOpenChange,
  title,
  align = 'right',
  children,
}: DropdownMenuProps) {
  const isMobile = useIsMobileViewport();
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || isMobile) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, isMobile, onOpenChange]);

  return (
    <div ref={containerRef} className="relative inline-block">
      {trigger}
      {isMobile && (
        <BottomSheet open={open} onClose={() => onOpenChange(false)} title={title}>
          <div className="space-y-1">{children}</div>
        </BottomSheet>
      )}
      <AnimatePresence>
        {open && !isMobile && (
          <motion.div
            initial={MOTION_VARIANTS.popover.initial}
            animate={MOTION_VARIANTS.popover.animate}
            exit={MOTION_VARIANTS.popover.exit}
            transition={MOTION_VARIANTS.popover.transition}
            style={{ transformOrigin: align === 'right' ? 'top right' : 'top left' }}
            className={`absolute z-50 mt-1.5 min-w-[200px] max-w-[90vw] rounded-lg border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#161618] shadow-xl p-1.5 ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
