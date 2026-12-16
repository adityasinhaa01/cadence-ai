export function CadenceLogo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Cadence logo"
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="8"
        className="fill-slate-900 dark:fill-slate-100"
      />
      <path
        d="M20.8 11.4A6.5 6.5 0 1 0 20.8 20.6"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        className="text-white dark:text-slate-900"
      />
      <circle
        cx="21.2"
        cy="16"
        r="2.1"
        style={{ fill: 'var(--accent-color)' }}
      />
    </svg>
  );
}
