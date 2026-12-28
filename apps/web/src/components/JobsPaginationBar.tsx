import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export type JobPageSize = 25 | 50 | 100 | 250 | 500 | 'all';

const PAGE_SIZE_OPTIONS: Array<JobPageSize> = [25, 50, 100, 250, 500, 'all'];

interface JobsPaginationBarProps {
  page: number;
  pageSize: JobPageSize;
  totalCount: number;
  totalStored: number;
  displayedCount: number;
  loading?: boolean;
  filteredActive?: boolean;
  compact?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: JobPageSize) => void;
}

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function JobsPaginationBar({
  page,
  pageSize,
  totalCount,
  totalStored,
  displayedCount,
  loading = false,
  filteredActive = false,
  compact = false,
  onPageChange,
  onPageSizeChange,
}: JobsPaginationBarProps) {
  const isAll = pageSize === 'all';
  const effectiveSize = isAll ? Math.max(1, totalCount) : pageSize;
  const totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalCount / effectiveSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = totalCount === 0 ? 0 : isAll ? 1 : (safePage - 1) * effectiveSize + 1;
  const endIdx =
    totalCount === 0
      ? 0
      : isAll
      ? displayedCount
      : Math.min(totalCount, startIdx + Math.max(0, displayedCount - 1));

  const pageNumbers = buildPageNumbers(safePage, totalPages);

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3 py-2.5 rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#161618] text-xs ${
        compact ? '' : ''
      }`}
    >
      {/* Left: Prominent accurate counts + Page Size selector */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
        <div className="font-mono-num text-[11.5px] text-[var(--text-secondary)]">
          {totalCount === 0 ? (
            <span>No matching jobs</span>
          ) : (
            <>
              Showing{' '}
              <strong className="text-[var(--text-primary)]">
                {startIdx}–{endIdx}
              </strong>{' '}
              of <strong className="text-[var(--text-primary)]">{totalCount}</strong>{' '}
              {filteredActive ? 'matching' : 'jobs'}
            </>
          )}
          {filteredActive && totalStored !== totalCount && (
            <span className="ml-1 text-[var(--text-muted)]">
              ({totalStored} total stored)
            </span>
          )}
          {!isAll && totalCount > 0 && (
            <span className="ml-1.5 text-[var(--text-muted)]">
              · Page {safePage} of {totalPages}
            </span>
          )}
        </div>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] shrink-0">
          <span>Per page:</span>
          <select
            aria-label="Jobs per page"
            value={pageSize === 'all' ? 'all' : String(pageSize)}
            disabled={loading}
            onChange={(e) => {
              const raw = e.target.value;
              onPageSizeChange(raw === 'all' ? 'all' : (Number(raw) as JobPageSize));
            }}
            className="min-h-[32px] px-2 py-1 rounded-md border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11.5px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer disabled:opacity-50"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={String(opt)} value={String(opt)}>
                {opt === 'all' ? `All — ${totalCount}` : `${opt} jobs`}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Right: Page Navigation (First / Prev / Pages / Next / Last) */}
      {!isAll && totalPages > 1 && (
        <div className="flex items-center justify-between sm:justify-end gap-1 shrink-0">
          <button
            type="button"
            disabled={loading || safePage <= 1}
            onClick={() => onPageChange(1)}
            aria-label="First page"
            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={loading || safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Previous page"
            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          {/* Compact Mobile Page Selector */}
          <select
            aria-label="Jump to page"
            value={safePage}
            disabled={loading}
            onChange={(e) => onPageChange(Number(e.target.value))}
            className="sm:hidden min-h-[34px] px-2 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11.5px] font-mono-num text-zinc-800 dark:text-zinc-100"
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <option key={p} value={p}>
                {p} / {totalPages}
              </option>
            ))}
          </select>

          {/* Desktop Numbered Page Buttons with Ellipses */}
          <div className="hidden sm:inline-flex items-center gap-1">
            {pageNumbers.map((entry, idx) =>
              entry === 'ellipsis' ? (
                <span key={`el-${idx}`} className="px-1 text-zinc-400">
                  …
                </span>
              ) : (
                <button
                  key={entry}
                  type="button"
                  disabled={loading}
                  onClick={() => onPageChange(entry)}
                  aria-current={entry === safePage ? 'page' : undefined}
                  className={`min-w-[32px] min-h-[32px] px-2 rounded-md text-[11.5px] font-mono-num font-medium transition cursor-pointer ${
                    entry === safePage
                      ? 'text-white shadow-2xs'
                      : 'border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                  style={entry === safePage ? { backgroundColor: 'var(--accent-color)' } : undefined}
                >
                  {entry}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            disabled={loading || safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Next page"
            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={loading || safePage >= totalPages}
            onClick={() => onPageChange(totalPages)}
            aria-label="Last page"
            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
