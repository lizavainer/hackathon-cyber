// One small icon per sector, drawn on a 24 x 24 grid.
// The same path data is used by the DOM (as SVG) and by the map canvas (as Path2D).

export const ICON_PATHS = {
  power: { d: 'M13.5 2 5 13.5h5.2L9 22l9-12h-5.4z', fill: true },
  water: { d: 'M12 2.8C12 2.8 5.5 10 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10 12 2.8 12 2.8z', fill: true },
  comms: { d: 'M12 11 8 21M12 11l4 10M9.6 17h4.8M12 11V9M8 9.6a5.6 5.6 0 0 1 8 0M5.4 7a9.4 9.4 0 0 1 13.2 0' },
  it: { d: 'M4.5 4.5h15v6h-15zM4.5 13.5h15v6h-15zM7.5 7.5h2M7.5 16.5h2M15 7.5h1.5M15 16.5h1.5' },
  influence: { d: 'M4 5h16v11H11l-4.5 4v-4H4zM8 9.5h8M8 12.5h5' },
  health: { d: 'M9.8 4h4.4v5.8H20v4.4h-5.8V20H9.8v-5.8H4V9.8h5.8z', fill: true },
  welfare: { d: 'M3.5 11.5 12 4l8.5 7.5M5.5 10v10h13V10M10 20v-5.5h4V20' },
  traffic: { d: 'M8.5 2.5h7v19h-7zM12 5.3v2M12 11v2M12 16.7v2' },
  banking: { d: 'M3.5 9.5 12 4l8.5 5.5zM5 20.5h14M6.5 10.5v7.5M10.2 10.5v7.5M13.8 10.5v7.5M17.5 10.5v7.5' },
  lighting: { d: 'M9 21h6M10 18h4M12 3a6 6 0 0 0-3.6 10.8c.8.7 1.2 1.4 1.2 2.2h4.8c0-.8.4-1.5 1.2-2.2A6 6 0 0 0 12 3z' },
}

export function Icon({ name, size = 16, className = '' }) {
  const p = ICON_PATHS[name] ?? ICON_PATHS.welfare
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
