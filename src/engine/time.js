// The database stores wall-clock times without a zone ("2026-11-30T10:20:00").
// We read them as UTC and print them as UTC, so the clock always shows what the sheet says.

export const ts = (iso) => (iso ? Date.parse(iso + 'Z') : null)
export const MIN = 60_000

const pad = (n) => String(n).padStart(2, '0')
export const hm = (ms) => {
  if (ms == null) return '--:--'
  const d = new Date(ms)
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}
export const hms = (ms) => `${hm(ms)}:${pad(new Date(ms).getUTCSeconds())}`

// "in 21 min", "18 min ago", "now"
export const rel = (ms, now) => {
  const m = Math.round((ms - now) / MIN)
  if (m === 0) return 'now'
  const abs = Math.abs(m)
  const text = abs >= 90 ? `${Math.floor(abs / 60)} h ${pad(abs % 60)} min` : `${abs} min`
  return m > 0 ? `in ${text}` : `${text} ago`
}

// "10:19" mentioned in a report, on the same day as `dayOf`
export const atClock = (dayOf, clock) => {
  const [h, m] = clock.split(':').map(Number)
  const d = new Date(dayOf)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m)
}
