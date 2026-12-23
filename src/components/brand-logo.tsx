export function BrandLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="6" y="3.5" width="20" height="25" rx="5" fill="#fbfaf7" />
      <path
        d="M6 13H26V23.5C26 26.2614 23.7614 28.5 21 28.5H11C8.23858 28.5 6 26.2614 6 23.5V13Z"
        fill="#e7efe8"
      />
      <rect
        x="6"
        y="3.5"
        width="20"
        height="25"
        rx="5"
        stroke="#24221f"
        strokeWidth="2"
      />
      <line
        x1="6.5"
        y1="13"
        x2="25.5"
        y2="13"
        stroke="#24221f"
        strokeWidth="2"
      />
      <line
        x1="10.5"
        y1="7.5"
        x2="10.5"
        y2="10"
        stroke="#24221f"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="10.5"
        y1="16.5"
        x2="10.5"
        y2="21.5"
        stroke="#47664b"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
