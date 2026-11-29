/**
 * The Command Center mark: a paper plane on a night-sky tile, leaving a dotted trail.
 * The same drawing is used for the app icon (assets/icon.icns) and, in one colour,
 * for the menu-bar icon (src/main/trayIcon.ts).
 */
export default function Logo({ size = 28, trail = size >= 40 }: { size?: number; trail?: boolean }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="100 100 824 824" aria-hidden="true">
      <defs>
        <linearGradient id="logo-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#25315A" />
          <stop offset="1" stopColor="#18203B" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#logo-sky)" />
      {trail && (
        <path
          d="M236 708 C 300 736, 372 716, 420 664"
          fill="none"
          stroke="#F4B63F"
          strokeWidth="30"
          strokeLinecap="round"
          strokeDasharray="0 62"
          opacity="0.85"
        />
      )}
      <g transform="translate(262 214) scale(22)" strokeLinejoin="round" strokeWidth="0.9">
        <path d="M2.8 10.9 L20.6 3.3 L10.4 13.4 Z" fill="#F4B63F" stroke="#F4B63F" />
        <path d="M21.2 3.9 L14.9 20.7 L11.4 14.4 Z" fill="#FFE2A0" stroke="#FFE2A0" />
        <path d="M10.6 15.3 L10.7 19.4 L12.7 17.2 Z" fill="#C9870F" stroke="#C9870F" />
      </g>
    </svg>
  );
}
