/** snippets/usp-icon.liquid — one stroke SVG icon, picked by name; unknown names get the return icon. */
export default function UspIcon({ icon }: { icon?: string | null }) {
  const svg = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.3', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' } as const;
  switch (icon) {
    case 'shipping':
      return (
        <svg {...svg}>
          <path d="M1.5 6.75A.75.75 0 0 1 2.25 6h11.5a.75.75 0 0 1 .75.75V16.5H1.5V6.75Z" />
          <path d="M14.5 9.5h3.6c.3 0 .58.13.77.36l2.4 2.9c.15.18.23.4.23.64v3.1h-7V9.5Z" />
          <circle cx="6" cy="18.5" r="1.9" />
          <circle cx="17.5" cy="18.5" r="1.9" />
        </svg>
      );
    case 'authentic':
      return (
        <svg {...svg}>
          <path d="M12 2.5 14.4 4l2.8-.3 1 2.6 2.4 1.5-.6 2.8.6 2.8-2.4 1.5-1 2.6-2.8-.3L12 19l-2.4-1.5-2.8.3-1-2.6-2.4-1.5.6-2.8-.6-2.8 2.4-1.5 1-2.6 2.8.3L12 2.5Z" />
          <path d="m8.75 10.75 2.25 2.25 4.25-4.5" />
          <path d="m8 18.5 1 3 3-1.75L15 21.5l1-3" />
        </svg>
      );
    case 'support':
      return (
        <svg {...svg}>
          <path d="M4.5 12a7.5 7.5 0 0 1 15 0" />
          <rect x="2.75" y="12" width="4" height="6" rx="1.75" />
          <rect x="17.25" y="12" width="4" height="6" rx="1.75" />
          <path d="M19.5 18a3.5 3.5 0 0 1-3.5 3.5h-2.5" />
          <rect x="11" y="20.25" width="3" height="2.5" rx="1.1" />
        </svg>
      );
    case 'size':
      return (
        <svg {...svg}>
          <rect x="2.5" y="8.5" width="19" height="7" rx="1.5" />
          <path d="M6.5 8.5v3M10.25 8.5v2M14 8.5v3M17.75 8.5v2" />
        </svg>
      );
    case 'quality':
      return (
        <svg {...svg}>
          <path d="m12 3 2.7 5.5 6.05.9-4.4 4.3 1.05 6.05L12 16.9l-5.4 2.85 1.05-6.05-4.4-4.3 6.05-.9L12 3Z" />
        </svg>
      );
    default:
      return (
        <svg {...svg}>
          <path d="M3 9.75 7.5 5.5v3h7.25A5.25 5.25 0 0 1 20 13.75 5.25 5.25 0 0 1 14.75 19H6.5" />
          <path d="M7.5 12.5v-4" />
        </svg>
      );
  }
}
