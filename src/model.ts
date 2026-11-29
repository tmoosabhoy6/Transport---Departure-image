// Board data + pure helpers. No React in here.

export interface Group {
  name: string
  pax: number | null // null when the sheet row lists several groups under one PAX number
}

export interface Pickup {
  id: string
  date: string // YYYY-MM-DD
  minutes: number // pickup time, minutes after midnight
  flight: string // display form, e.g. "TK 0843", or "MS 628 + PC 657" when flights leave together
  flights: string[] // each flight in the pickup, display form
  airport: string // 'Baghdad Airport' | 'Najaf Airport' | other
  point: string // pickup point
  vehicle: string // "Bus + StarX"
  groups: Group[]
  pax: number // sum of the sheet's PAX cells for the rows in this pickup
  rows: number[] // sheet row numbers that fed this pickup
}

export interface Board {
  date: string // YYYY-MM-DD
  notice: string
  noticeStrong: string
  pickups: Pickup[]
}

export const DEFAULT_NOTICE = 'Be at your pickup point'
export const DEFAULT_NOTICE_STRONG = '15 minutes early'

// ---------- dates (local YYYY-MM-DD strings) ----------

export function toISO(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDays(iso: string, n: number): string {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

/** Today's date. `?today=YYYY-MM-DD` in the URL overrides it (handy for testing). */
export function todayISO(): string {
  const q = new URLSearchParams(location.search).get('today')
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q
  return toISO(new Date())
}

/** "Sunday 29 November" */
export function longDate(iso: string): string {
  const d = fromISO(iso)
  const wd = d.toLocaleDateString('en-GB', { weekday: 'long' })
  const mo = d.toLocaleDateString('en-GB', { month: 'long' })
  return `${wd} ${d.getDate()} ${mo}`
}

/** "Sun 29 Nov" */
export function shortDate(iso: string): string {
  const d = fromISO(iso)
  const wd = d.toLocaleDateString('en-GB', { weekday: 'short' })
  const mo = d.toLocaleDateString('en-GB', { month: 'short' })
  return `${wd} ${d.getDate()} ${mo}`
}

// ---------- time ----------

export function clock(minutes: number): { time: string; meridiem: 'AM' | 'PM' } {
  const h24 = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return { time: `${h12}:${String(m).padStart(2, '0')}`, meridiem: h24 < 12 ? 'AM' : 'PM' }
}

export const timeText = (minutes: number) => {
  const c = clock(minutes)
  return `${c.time} ${c.meridiem}`
}

// ---------- flights ----------

/** "TK 843", "tk0843", "TK-843" → "TK843" (for comparing) */
export function normaliseFlight(f: string): string {
  const s = f.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const m = s.match(/^([A-Z]{3}|[A-Z0-9]{2})(\d{1,5})([A-Z]?)$/)
  if (!m) return s
  return m[1] + String(Number(m[2])) + m[3]
}

/** "tk0843" → "TK 0843" (for showing; keeps the digits as typed) */
export function displayFlight(f: string): string {
  const s = f.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const m = s.match(/^([A-Z]{3}|[A-Z0-9]{2})(\d{1,5}[A-Z]?)$/)
  return m ? `${m[1]} ${m[2]}` : f.trim().toUpperCase()
}

// ---------- grouping ----------

export function sortedPickups(pickups: Pickup[]): Pickup[] {
  return [...pickups].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.minutes - b.minutes))
}

export function groupByDay(pickups: Pickup[]) {
  const days: { date: string; items: Pickup[] }[] = []
  for (const p of sortedPickups(pickups)) {
    const last = days[days.length - 1]
    if (last && last.date === p.date) last.items.push(p)
    else days.push({ date: p.date, items: [p] })
  }
  return days
}

// ---------- WhatsApp text ----------

export function whatsappText(b: Board): string {
  const today = todayISO()
  const lines: string[] = [`*Transport · Departures · ${longDate(b.date)}*`]
  for (const day of groupByDay(b.pickups)) {
    lines.push('', `*${day.date === today ? 'Tonight · ' : ''}${longDate(day.date)}*`)
    for (const p of day.items) {
      const groups = p.groups.map((g) => (g.pax != null ? `${g.name} ${g.pax}` : g.name)).join(', ')
      const allKnown = p.groups.every((g) => g.pax != null)
      const who = allKnown && p.groups.length === 1 ? groups : `${groups} (${p.pax} pax)`
      lines.push([timeText(p.minutes), who, `From ${p.point}`, p.flight || 'Flight TBC'].join(' — '))
    }
  }
  if (b.notice.trim() || b.noticeStrong.trim()) lines.push('', `${b.notice.trim()} *${b.noticeStrong.trim()}*`.trim())
  return lines.join('\n')
}
