export function CadenceLogo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} text-zinc-900 dark:text-zinc-100`}
      aria-label="Cadence logo"
    >
      <g transform="translate(32 32) skewX(-10) translate(-32 -32)">
        {/* 4 rhythmic tempo bars representing cadence, time-blocks, and momentum */}
        <rect x="9" y="34" width="8.5" height="18" rx="4.25" fill="currentColor" fillOpacity="0.55" />
        <rect x="21.5" y="13" width="8.5" height="39" rx="4.25" fill="currentColor" />
        <rect x="34" y="23" width="8.5" height="29" rx="4.25" fill="currentColor" fillOpacity="0.82" />
        <rect x="46.5" y="29" width="8.5" height="23" rx="4.25" fill="currentColor" />
        <circle cx="50.75" cy="17.5" r="4.25" className="fill-emerald-600 dark:fill-emerald-400" />
      </g>
    </svg>
  );
}
