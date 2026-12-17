export function CadenceLogo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} text-[#18202C] dark:text-zinc-100`}
      aria-label="Cadence logo"
    >
      <g fill="currentColor">
        <path d="M29.4 4.5 L18.5 5.8 C11.2 6.8 6.8 11.2 5.8 18.5 L4.5 29.4 C15.8 25.4 25.4 15.8 29.4 4.5 Z" />
        <path
          d="M29.4 4.5 L18.5 5.8 C11.2 6.8 6.8 11.2 5.8 18.5 L4.5 29.4 C15.8 25.4 25.4 15.8 29.4 4.5 Z"
          transform="rotate(90 32 32)"
        />
        <path
          d="M29.4 4.5 L18.5 5.8 C11.2 6.8 6.8 11.2 5.8 18.5 L4.5 29.4 C15.8 25.4 25.4 15.8 29.4 4.5 Z"
          transform="rotate(180 32 32)"
        />
        <path
          d="M29.4 4.5 L18.5 5.8 C11.2 6.8 6.8 11.2 5.8 18.5 L4.5 29.4 C15.8 25.4 25.4 15.8 29.4 4.5 Z"
          transform="rotate(270 32 32)"
        />
      </g>
    </svg>
  );
}
