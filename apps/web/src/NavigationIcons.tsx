const strokes = {
  viewBox: "0 0 24 24",
  width: 23,
  height: 23,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export function LiveIcon() {
  return (
    <svg {...strokes} className="live-icon">
      <path d="M7 3.5h10c3 0 5 2 5 5v5c0 3-2 5-5 5h-6L6 22v-3.6a5 5 0 0 1-4-4.9v-5c0-3 2-5 5-5Z" />
      <path d="M7.5 10v2" />
      <path d="M10.5 7.5v7" />
      <path d="M13.5 9v4" />
      <path d="M16.5 10v2" />
    </svg>
  );
}

export function HistoryIcon() {
  return (
    <svg {...strokes} className="history-icon">
      <path d="M3 5v5h5M3.3 9a9 9 0 1 1 .6 7" />
      <path d="M12 7.5V12l3.5 2" />
    </svg>
  );
}

export function SettingsIcon() {
  return (
    <svg {...strokes} className="settings-icon">
      <path d="M3 7.5h18M3 16.5h18" />
      <circle cx="8" cy="7.5" r="2.8" fill="white" />
      <circle cx="16" cy="16.5" r="2.8" fill="white" />
    </svg>
  );
}
