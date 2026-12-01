// One small icon per infrastructure domain, drawn on a 24 x 24 grid.
// The same path data is used by the DOM (as SVG) and by the map canvas (as Path2D).

export const ICON_PATHS = {
  power: { d: 'M13.5 2 5 13.5h5.2L9 22l9-12h-5.4z', fill: true },
  water: { d: 'M12 2.8C12 2.8 5.5 10 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10 12 2.8 12 2.8z', fill: true },
  communications: { d: 'M12 11 8 21M12 11l4 10M9.6 17h4.8M12 11V9M8 9.6a5.6 5.6 0 0 1 8 0M5.4 7a9.4 9.4 0 0 1 13.2 0' },
  it_service: { d: 'M4.5 4.5h15v6h-15zM4.5 13.5h15v6h-15zM7.5 7.5h2M7.5 16.5h2M15 7.5h1.5M15 16.5h1.5' },
  cyber: { d: 'M12 2.8 19 5.8v5.4c0 4.5-3 8-7 10-4-2-7-5.5-7-10V5.8zM9 12l2.2 2.2L15.2 10' },
  health: { d: 'M9.8 4h4.4v5.8H20v4.4h-5.8V20H9.8v-5.8H4V9.8h5.8z', fill: true },
  public_safety: { d: 'M3.5 11.5 12 4l8.5 7.5M5.5 10v10h13V10M10 20v-5.5h4V20' },
  transport: { d: 'M8.5 2.5h7v19h-7zM12 5.3v2M12 11v2M12 16.7v2' },
}

export function Icon({ name, size = 16, className = '' }) {
  const p = ICON_PATHS[name] ?? ICON_PATHS.public_safety
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={p.d}
        fill={p.fill ? 'currentColor' : 'none'}
        stroke={p.fill ? 'none' : 'currentColor'}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
