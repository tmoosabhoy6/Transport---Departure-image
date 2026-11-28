// Data model + pure helpers. No React in here so it stays easy to test.

export type Mode = 'departures' | 'arrivals'
export type Meridiem = 'AM' | 'PM'

export interface Group {
  id: string
  name: string
  pax: number | null
}

export interface Pickup {
  id: string
  date: string // YYYY-MM-DD
  hour: number | null // 1..12
  minute: number | null // 0..59
  meridiem: Meridiem
  flight: string
  airport: string // 'Baghdad Airport' | 'Najaf Airport' | free text
  point: string // pickup point (departures) / drop point (arrivals)
  vehicles: string[] // preset vehicles, in tap order
  vehicleExtra: string // free text vehicle
  groups: Group[]
}

export interface Board {
  id: string
  mode: Mode
  date: string // YYYY-MM-DD
  notice: string
  noticeStrong: string
  pickups: Pickup[]
  updatedAt: number
}

export const AIRPORTS = [
  { label: 'Baghdad', code: 'BGW', name: 'Baghdad Airport' },
  { label: 'Najaf', code: 'NJF', name: 'Najaf Airport' },
] as const

export const POINTS = ['Al Emara', 'Faiz'] as const
export const VEHICLES = ['Bus', '2 Buses', 'Coaster', 'Carnival', 'StarX'] as const

export const DEFAULT_NOTICE = 'Be at your pickup point'
export const DEFAULT_NOTICE_STRONG = '15 minutes early'

export const uid = () => Math.random().toString(36).slice(2, 10)

// ---------- dates (all local, YYYY-MM-DD strings, no timezone surprises) ----------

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

// ---------- pickups ----------

export function hasTime(p: Pickup) {
  return p.hour != null && p.minute != null
}

/** minutes since midnight, 24h; null when the time is incomplete */
export function minutesOf(p: Pickup): number | null {
  if (!hasTime(p)) return null
  const h = (p.hour! % 12) + (p.meridiem === 'PM' ? 12 : 0)
  return h * 60 + p.minute!
}

export function timeLabel(p: Pickup): string {
  if (!hasTime(p)) return '–:––'
  return `${p.hour}:${String(p.minute).padStart(2, '0')}`
}

export function totalPax(p: Pickup): number {
  return p.groups.reduce((s, g) => s + (g.pax && g.pax > 0 ? g.pax : 0), 0)
}

export function vehicleLabel(p: Pickup): string {
  return [...p.vehicles, p.vehicleExtra.trim()].filter(Boolean).join(' + ')
}

export function namedGroups(p: Pickup) {
  return p.groups.filter((g) => g.name.trim() || g.pax)
}

/** "TK 843", "tk0843", "TK-843" → "TK843" */
export function normaliseFlight(f: string): string {
  const s = f.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const m = s.match(/^([A-Z]{3}|[A-Z0-9]{2})(\d{1,5})([A-Z]?)$/)
  if (!m) return s
  return m[1] + String(Number(m[2])) + m[3]
}

/** sorted by date then time; untimed pickups sink to the end of their day; ties keep card order */
export function sortedPickups(pickups: Pickup[]): Pickup[] {
  return pickups
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      if (a.p.date !== b.p.date) return a.p.date < b.p.date ? -1 : 1
      const ma = minutesOf(a.p) ?? 1e9
      const mb = minutesOf(b.p) ?? 1e9
      return ma - mb || a.i - b.i
    })
    .map((x) => x.p)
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

// ---------- warnings (never blockers) ----------

export function pickupWarnings(p: Pickup, all: Pickup[]): string[] {
  const w: string[] = []
  if (!hasTime(p)) w.push('No pickup time yet')
  if (!p.flight.trim()) w.push('No flight number')
  const gs = namedGroups(p)
  if (gs.length === 0) w.push('No groups added')
  else {
    if (gs.some((g) => !g.name.trim())) w.push('A group has no name')
    if (gs.some((g) => !g.pax)) w.push('A group has no pax count')
  }
  if (!p.airport.trim()) w.push('No airport')
  if (!p.point.trim()) w.push('No pickup point')

  const key = normaliseFlight(p.flight)
  if (key && hasTime(p)) {
    const clash = all.find(
      (o) =>
        o.id !== p.id &&
        normaliseFlight(o.flight) === key &&
        hasTime(o) &&
        (o.date !== p.date || minutesOf(o) !== minutesOf(p)),
    )
    if (clash) {
      w.push(
        `Same flight as ${clash.flight.trim()} (${shortDate(clash.date)}, ${timeLabel(clash)} ${clash.meridiem}) but a different pickup time`,
      )
    }
  }
  return w
}

// ---------- factories ----------

export function newGroup(name = '', pax: number | null = null): Group {
  return { id: uid(), name, pax }
}

export function newPickup(date: string): Pickup {
  return {
    id: uid(),
    date,
    hour: null,
    minute: null,
    meridiem: 'PM',
    flight: '',
    airport: 'Baghdad Airport',
    point: 'Al Emara',
    vehicles: [],
    vehicleExtra: '',
    groups: [newGroup()],
  }
}

export function newBoard(partial: Partial<Board> = {}): Board {
  return {
    id: uid(),
    mode: 'departures',
    date: addDays(todayISO(), 1),
    notice: DEFAULT_NOTICE,
    noticeStrong: DEFAULT_NOTICE_STRONG,
    pickups: [],
    updatedAt: Date.now(),
    ...partial,
  }
}

export function clonePickup(p: Pickup, dayShift = 0): Pickup {
  return {
    ...p,
    id: uid(),
    date: dayShift ? addDays(p.date, dayShift) : p.date,
    vehicles: [...p.vehicles],
    groups: p.groups.map((g) => ({ ...g, id: uid() })),
  }
}

// ---------- seed data / acceptance test ----------

function seed(
  date: string,
  time: string,
  flight: string,
  airport: string,
  point: string,
  vehicles: string[],
  groups: [string, number][],
): Pickup {
  const [, h, m, mer] = time.match(/^(\d+):(\d+) (AM|PM)$/)!
  return {
    id: uid(),
    date,
    hour: Number(h),
    minute: Number(m),
    meridiem: mer as Meridiem,
    flight,
    airport,
    point,
    vehicles,
    vehicleExtra: '',
    groups: groups.map(([n, p]) => newGroup(n, p)),
  }
}

export function sampleBoard(): Board {
  const B = 'Baghdad Airport'
  const N = 'Najaf Airport'
  return newBoard({
    mode: 'departures',
    date: '2026-11-29',
    pickups: [
      seed('2026-11-28', '8:00 PM', 'TK 303', B, 'Al Emara', ['Bus', 'StarX'], [['NAJMI', 45], ['FH AMERICA', 5]]),
      seed('2026-11-28', '9:00 PM', 'TK 843', B, 'Faiz', ['Coaster'], [['SNS', 13]]),
      seed('2026-11-28', '10:00 PM', 'MS 628', B, 'Al Emara', ['2 Buses'], [
        ['FH MUMBAI', 50], ['MAIMOON', 25], ['SHAHI', 6], ['HUSENI', 2], ['HAVRA', 2], ['AL MAS', 2],
      ]),
      seed('2026-11-28', '11:30 PM', 'TK 803', B, 'Faiz', ['Carnival'], [['GOLDEN', 2], ['SNS', 1]]),
      seed('2026-11-29', '12:00 AM', 'RJ 843', N, 'Al Emara', ['Bus'], [['NAJMI', 33]]),
      seed('2026-11-29', '5:00 AM', 'TK 0843', B, 'Al Emara', ['Bus'], [['SNS', 18]]),
      seed('2026-11-29', '3:00 PM', 'IA 431', B, 'Al Emara', ['Bus'], [['KERI', 29]]),
    ],
  })
}

// ---------- WhatsApp text ----------

export function whatsappText(b: Board): string {
  const today = todayISO()
  const title = b.mode === 'departures' ? 'Departures' : 'Arrivals'
  const lines: string[] = [`*Transport · ${title} · ${longDate(b.date)}*`]
  for (const day of groupByDay(b.pickups)) {
    lines.push('', `*${day.date === today ? 'Tonight · ' : ''}${longDate(day.date)}*`)
    for (const p of day.items) {
      const groups = namedGroups(p)
        .map((g) => `${g.name.trim()} ${g.pax ?? ''}`.trim())
        .join(', ')
      const time = hasTime(p) ? `${timeLabel(p)} ${p.meridiem}` : 'Time TBC'
      const where = `${b.mode === 'departures' ? 'From' : 'To'} ${p.point.trim() || '?'}`
      lines.push([time, groups || '—', where, p.flight.trim() || 'Flight TBC'].join(' — '))
    }
  }
  if (b.notice.trim() || b.noticeStrong.trim()) {
    lines.push('', `${b.notice.trim()} *${b.noticeStrong.trim()}*`.trim())
  }
  return lines.join('\n')
}
