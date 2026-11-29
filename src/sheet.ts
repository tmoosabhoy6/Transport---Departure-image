// Turns the Departures section copied from the Google Sheet into board pickups.
//
// What each column means (matched by header name, so column order can change):
//   Tour ID · GROUP · PAX · ROUTE (BA = Baghdad, NA = Najaf) · FLIGHT · VEHICLE
//   TIME (flight time) · PICKUP TIME · QTY · ACCOMODATION · OUT TIMING
// The Arabic transport note (any cell with Arabic letters) carries the real plan, e.g.
//   "باص + استاركس مغادرة الى مطار بغداد الساعة 8:00 اليوم بالليل"
//   → vehicle "Bus + StarX", Baghdad Airport, pickup 8:00 PM.
// The pickup date is worked out from the flight: the last time the pickup clock time
// happens before the flight on the board date.
// Rows filled with the same colour in the sheet leave together, even on different flights:
// the paste carries that colour as a last "colour:#rrggbb" cell (see clipboardHtml.ts).

import { COLOUR_CELL } from './clipboardHtml'
import { type Board, type Group, type Pickup, DEFAULT_NOTICE, DEFAULT_NOTICE_STRONG, addDays, displayFlight, normaliseFlight, timeText } from './model'

export interface SkippedRow {
  row: number
  groups: string
  flight: string
  note: string
  reason: string
}

export interface ParseResult {
  board: Board | null
  dateFound: boolean
  coloured: boolean // the paste carried the sheet's row colours
  skipped: SkippedRow[]
  warnings: string[]
  info: string[]
  rowCount: number
}

type Col = 'tour' | 'group' | 'pax' | 'route' | 'flight' | 'vehicle' | 'time' | 'pickup' | 'qty' | 'accom' | 'out'

// column order in the sheet today; used when the header row isn't pasted
const DEFAULT_COLS: Col[] = ['tour', 'group', 'pax', 'route', 'flight', 'vehicle', 'time', 'pickup', 'qty', 'accom', 'out']

const ARABIC = /[؀-ۿ]/

// ---------- low-level helpers ----------

/** Google Sheets copies as TSV; cells with line breaks or tabs come wrapped in quotes. */
export function parseTSV(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === '\t') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

/** ٠١٢٣٤٥٦٧٨٩ / ۰۱۲۳... → 0123..., Arabic comma/colon variants → ASCII */
function westernDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫|٬/g, ':')
}

/** "11:25 AM", "2:50AM", "6:00MA", "10:00PM", "22:15" → minutes after midnight */
export function parseClock(raw: string): number | null {
  const s = westernDigits(raw).trim().toUpperCase()
  const m = s.match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*([AP]\.?\s*M\.?|MA|MP)?/)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  const mer = m[3]?.replace(/[^AP]/g, '')
  if (mer === 'P' && h < 12) h += 12
  if (mer === 'A' && h === 12) h = 0
  return h * 60 + min
}

function header(cell: string): Col | null {
  const s = cell.trim().toLowerCase()
  if (!s) return null
  if (s.includes('tour')) return 'tour'
  if (s.includes('group')) return 'group'
  if (s === 'pax' || s.startsWith('pax')) return 'pax'
  if (s.includes('route')) return 'route'
  if (s.includes('flight')) return 'flight'
  if (s.includes('vehicle')) return 'vehicle'
  if (s.includes('pickup') || s.includes('pick up')) return 'pickup'
  if (s.includes('out')) return 'out'
  if (s.includes('time')) return 'time'
  if (s.includes('qty')) return 'qty'
  if (s.includes('accom')) return 'accom'
  return null
}

function findDate(lines: string[][]): string | null {
  for (const r of lines) {
    for (const cell of r) {
      const m = westernDigits(cell).match(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{2,4})/)
      if (m) {
        const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
        const mo = Number(m[2])
        const d = Number(m[1])
        if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      }
    }
  }
  return null
}

// ---------- reading the Arabic note ----------

const VEHICLE_PATTERNS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/(\d+)\s*باص(?:ات|ين)?/g, (m) => (Number(m[1]) === 1 ? 'Bus' : `${m[1]} Buses`)],
  [/باصين/g, () => '2 Buses'],
  [/باص(?:ات)?/g, () => 'Bus'],
  [/(\d+)\s*كوستر(?:ات)?/g, (m) => (Number(m[1]) === 1 ? 'Coaster' : `${m[1]} Coasters`)],
  [/كوستر(?:ات)?/g, () => 'Coaster'],
  [/كا?رنفال/g, () => 'Carnival'],
  [/ا?ستا?ري?كس/g, () => 'StarX'],
  [/جي\s*ام\s*سي|جمس/g, () => 'GMC'],
  [/ها?يس/g, () => 'Hiace'],
  [/فان/g, () => 'Van'],
  [/تاكسي/g, () => 'Taxi'],
  [/سيار[ةه]/g, () => 'Car'],
]

/** "2 باصات … وواحد باص مرجع …" → "2 Buses" (only the part before "مغادرة"/the time) */
export function vehicleFromNote(note: string): string {
  const head = note.split(/مغادر|الساعة|الساعه/)[0]
  const found: { at: number; end: number; label: string }[] = []
  for (const [re, label] of VEHICLE_PATTERNS) {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(head))) {
      const at = m.index
      const end = at + m[0].length
      if (!found.some((f) => at < f.end && end > f.at)) found.push({ at, end, label: label(m) })
    }
  }
  return found
    .sort((a, b) => a.at - b.at)
    .map((f) => f.label)
    .join(' + ')
}

function airportFrom(route: string, note: string): string {
  const r = route.trim().toUpperCase()
  if (r.startsWith('B')) return 'Baghdad Airport'
  if (r.startsWith('N')) return 'Najaf Airport'
  if (/بغداد/.test(note)) return 'Baghdad Airport'
  if (/النجف|نجف/.test(note)) return 'Najaf Airport'
  return r || ''
}

type Part = 'am' | 'pm' | 'night' | 'noon' | null

/** The pickup clock time in the note ("الساعة 10:00 اليوم بالليل") and the part of day words after it. */
export function timeFromNote(note: string): { h: number; m: number; part: Part } | null {
  const s = westernDigits(note)
  const m = s.match(/(?:الساع[ةه])\s*(\d{1,2})(?:\s*[:.]\s*(\d{2}))?/) ?? s.match(/(\d{1,2})\s*:\s*(\d{2})/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (h > 23 || min > 59) return null
  // qualifier words that follow, up to the next clause ("… وواحد باص …")
  const after = s.slice((m.index ?? 0) + m[0].length).split(/\sو(?=\S)/)[0]
  let part: Part = null
  if (/صباح|الصبح|صبحا|فجر/.test(after)) part = 'am'
  else if (/ظهر/.test(after)) part = 'noon'
  else if (/ليل|الليلة/.test(after)) part = 'night'
  else if (/عصر|مساء|مغرب|عشاء/.test(after)) part = 'pm'
  return { h, m: min, part }
}

/** Candidate clock times (minutes) for a note time, most likely first. */
function candidates(t: { h: number; m: number; part: Part }): number[] {
  const { h, m, part } = t
  if (h > 12) return [h * 60 + m]
  const am = (h % 12) * 60 + m
  const pm = ((h % 12) + 12) * 60 + m
  switch (part) {
    case 'am':
      return [am]
    case 'pm':
      return [pm]
    case 'noon':
      return h === 12 || h <= 5 ? [pm] : [am]
    case 'night':
      return h === 12 || h <= 4 ? [am] : [pm] // "12:00 بالليل" is midnight
    default:
      return [am, pm]
  }
}

/** Place a clock time on a date: the last time it happens before the flight. */
function placeBefore(clockMin: number, flightDate: string, flightMin: number): { date: string; gap: number } {
  const date = clockMin < flightMin ? flightDate : addDays(flightDate, -1)
  const gap = clockMin < flightMin ? flightMin - clockMin : flightMin + 1440 - clockMin
  return { date, gap }
}

function pointFrom(accom: string, note: string): string {
  const a = accom.trim()
  if (/فيض|faiz|fayz/i.test(a) || /من\s*(?:ال)?فيض/.test(note)) return 'Faiz'
  if (/عمار|emara|imara/i.test(a)) return 'Al Emara'
  if (a && !ARABIC.test(a) && !/^\d/.test(a)) return a
  return 'Al Emara'
}

function splitGroups(cell: string): string[] {
  return cell
    .split(/[/,،+&]/)
    .map((g) => g.trim().replace(/\s+/g, ' ').toUpperCase())
    .filter(Boolean)
}

// ---------- the parser ----------

interface Row {
  n: number
  groups: string[]
  pax: number | null
  flight: string
  flightKey: string
  airport: string
  vehicle: string
  note: string
  point: string
  colour: string | null // row fill colour from the sheet: rows of one colour leave together
  flightMin: number | null
  pickupMin: number | null // explicit PICKUP TIME / note, resolved below
  date: string | null
  inheritedFrom?: number
}

let idSeq = 0

const who = (r: Row) => r.groups.join('/') || `row ${r.n}`
const slot = (r: Row) => `${r.date} ${r.pickupMin}`

export function parseSheet(text: string, todayFallback: string): ParseResult {
  const grid = parseTSV(text.replace(/\u00a0/g, ' '))
  const warnings: string[] = []
  const info: string[] = []
  const skipped: SkippedRow[] = []

  // the "colour:#rrggbb" cell added when the paste came with the sheet's cell colours
  const colours = grid.map((r) => {
    const i = r.findIndex((c) => COLOUR_CELL.test(c.trim()))
    if (i < 0) return null
    const colour = r[i].trim().match(COLOUR_CELL)![1].toLowerCase()
    r.splice(i, 1)
    return colour
  })

  // header row (if pasted) → column map
  let cols: (Col | null)[] = DEFAULT_COLS
  let start = 0
  const hi = grid.findIndex((r) => r.some((c) => /tour\s*id/i.test(c)) || r.filter((c) => header(c)).length >= 4)
  if (hi >= 0) {
    cols = grid[hi].map(header)
    start = hi + 1
  }
  const dateFromSheet = findDate(grid.slice(0, Math.max(hi, 0) + 1)) ?? findDate(grid.slice(0, 3))
  const boardDate = dateFromSheet ?? addDays(todayFallback, 1)

  const get = (r: string[], c: Col) => {
    const i = cols.indexOf(c)
    return i >= 0 ? (r[i] ?? '').trim() : ''
  }

  const rows: Row[] = []
  for (let i = start; i < grid.length; i++) {
    const r = grid[i]
    const groupCell = get(r, 'group')
    const flightCell = get(r, 'flight')
    if (!groupCell && !flightCell) continue
    if (header(groupCell) === 'group') continue // a repeated header line
    const note = r.filter((c) => ARABIC.test(c)).join(' ').replace(/\s+/g, ' ').trim()
    const paxRaw = westernDigits(get(r, 'pax')).replace(/[^\d]/g, '')
    const vehicleCol = get(r, 'vehicle')
    rows.push({
      n: i + 1,
      groups: splitGroups(groupCell),
      pax: paxRaw ? Number(paxRaw) : null,
      flight: flightCell ? displayFlight(flightCell) : '',
      flightKey: normaliseFlight(flightCell),
      airport: airportFrom(get(r, 'route'), note),
      vehicle: vehicleCol && !ARABIC.test(vehicleCol) ? vehicleCol : vehicleFromNote(note),
      note,
      point: pointFrom(get(r, 'accom'), note),
      colour: colours[i],
      flightMin: parseClock(get(r, 'time')),
      pickupMin: null,
      date: null,
    })
  }

  // rows that end up in one pickup are joined here (union-find over row indexes)
  const parent = rows.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const join = (a: Row, b: Row) => {
    parent[find(rows.indexOf(a))] = find(rows.indexOf(b))
  }
  const inherit = (row: Row, from: Row) => {
    row.pickupMin = from.pickupMin
    row.date = from.date
    row.inheritedFrom = from.n
    if (!row.vehicle) row.vehicle = from.vehicle
  }

  // 1. pickup time + date for rows that say when
  for (const row of rows) {
    const explicit = parseClock(get(grid[row.n - 1], 'pickup'))
    const fromNote = timeFromNote(row.note)
    const options = explicit != null ? [explicit] : fromNote ? candidates(fromNote) : []
    if (!options.length) continue
    if (row.flightMin != null) {
      // pick the reading that lands soonest before the flight (but at least an hour before)
      const placed = options
        .map((c) => ({ c, ...placeBefore(c, boardDate, row.flightMin!) }))
        .sort((a, b) => (a.gap >= 60 ? a.gap : a.gap + 1e5) - (b.gap >= 60 ? b.gap : b.gap + 1e5))[0]
      row.pickupMin = placed.c
      row.date = placed.date
    } else {
      // no flight time: evening pickups are the night before the board date
      row.pickupMin = options[0]
      row.date = options[0] >= 12 * 60 ? addDays(boardDate, -1) : boardDate
      warnings.push(`Row ${row.n} (${row.groups.join('/') || '?'}): no flight time, so the pickup date is a guess (${row.date}).`)
    }
  }

  // 2. rows of one colour leave together, even on different flights
  const byColour = new Map<string, Row[]>()
  for (const row of rows) if (row.colour) byColour.set(row.colour, [...(byColour.get(row.colour) ?? []), row])
  for (const members of byColour.values()) {
    if (members.length < 2) continue
    const timed = members.filter((r) => r.pickupMin != null)
    const slots = [...new Set(timed.map(slot))]
    if (slots.length > 1) {
      warnings.push(
        `Rows ${members.map((r) => r.n).join(', ')} are the same colour in the sheet, but their notes give different pickup times (${timed
          .map((r) => `${who(r)} ${timeText(r.pickupMin!)}`)
          .join(', ')}), so they were not joined.`,
      )
      continue
    }
    if (!timed.length) continue
    const lead = timed[0]
    for (const row of members) {
      if (row.pickupMin == null) inherit(row, lead)
      join(row, lead)
    }
    info.push(
      `Same colour in the sheet, so these leave together at ${timeText(lead.pickupMin!)}: ${members
        .map((r) => `${who(r)}${r.flight ? ` (${r.flight})` : ''}`)
        .join(', ')}.`,
    )
  }

  // 3. rows still with no time ride with another row on the same flight
  for (const row of rows) {
    if (row.pickupMin != null) continue
    const mates = rows.filter((o) => o !== row && o.pickupMin != null && row.flightKey && o.flightKey === row.flightKey)
    const distinct = [...new Set(mates.map(slot))]
    if (distinct.length === 1) {
      const o = mates[0]
      inherit(row, o)
      info.push(`${row.groups.join('/')} has no note of its own, so it joins ${o.flight} at ${timeText(o.pickupMin!)} (row ${o.n}).`)
    } else {
      skipped.push({
        row: row.n,
        groups: row.groups.join(' / '),
        flight: row.flight,
        note: row.note,
        reason:
          distinct.length > 1
            ? `${row.flight} has several pickup times, so it is unclear which one`
            : row.note
              ? 'The note has no pickup time'
              : 'No transport note',
      })
    }
  }

  // 4. same flight + same pickup date/time is one pickup too
  const placed = rows.filter((r) => r.pickupMin != null && r.date != null)
  for (const row of placed) {
    const first = placed.find((o) => o.flightKey && o.flightKey === row.flightKey && slot(o) === slot(row))
    if (first && first !== row) join(row, first)
  }

  // 5. build the pickups, in sheet order
  const pickups: Pickup[] = []
  const byRoot = new Map<number, Pickup>()
  for (const row of placed) {
    const root = find(rows.indexOf(row))
    let p = byRoot.get(root)
    if (!p) {
      p = {
        id: `p${++idSeq}`,
        date: row.date!,
        minutes: row.pickupMin!,
        flight: '',
        flights: [],
        airport: row.airport,
        point: row.point,
        vehicle: row.vehicle,
        groups: [],
        pax: 0,
        rows: [],
      }
      byRoot.set(root, p)
      pickups.push(p)
    }
    if (row.inheritedFrom == null) {
      if (row.vehicle) p.vehicle = p.vehicle && p.vehicle !== row.vehicle && p.rows.length ? p.vehicle : row.vehicle
      if (row.point !== 'Al Emara') p.point = row.point
    }
    if (!p.airport) p.airport = row.airport
    else if (row.airport && row.airport !== p.airport)
      warnings.push(`Row ${row.n} (${who(row)}) goes to ${row.airport} but leaves with a pickup for ${p.airport}.`)
    if (row.flight && !p.flights.some((f) => normaliseFlight(f) === row.flightKey)) p.flights.push(row.flight)
    const single = row.groups.length === 1
    for (const name of row.groups) {
      const g: Group = { name, pax: single ? row.pax : null }
      const same = p.groups.find((x) => x.name === name)
      if (same && same.pax != null && g.pax != null) same.pax += g.pax
      else if (!same) p.groups.push(g)
    }
    p.pax += row.pax ?? 0
    p.rows.push(row.n)
    if (row.pax == null) warnings.push(`Row ${row.n} (${row.groups.join('/')}): PAX is empty.`)
    if (!row.groups.length) warnings.push(`Row ${row.n}: GROUP is empty.`)
    // a row that took its time from another row: is that time still well before its own flight?
    if (row.inheritedFrom != null && row.flightMin != null) {
      const gap = (row.date === boardDate ? 0 : 1440) + row.flightMin - row.pickupMin!
      if (gap < 60)
        warnings.push(`${who(row)} (${row.flight}, ${timeText(row.flightMin)}) leaves at ${timeText(row.pickupMin!)}, under an hour before the flight.`)
    }
  }
  for (const p of pickups) {
    p.flight = p.flights.join(' + ')
    if (!p.vehicle) warnings.push(`${p.flight || 'A pickup'} at ${timeText(p.minutes)}: no vehicle found in the note.`)
    if (!p.airport) warnings.push(`${p.flight || 'A pickup'} at ${timeText(p.minutes)}: airport unknown (ROUTE is empty).`)
    if (!p.flight) warnings.push(`A pickup at ${timeText(p.minutes)} has no flight number.`)
  }

  // 6. same flight, different pickup times
  const byFlight = new Map<string, Pickup[]>()
  for (const p of pickups) {
    for (const f of p.flights) {
      const k = normaliseFlight(f)
      if (k) byFlight.set(k, [...(byFlight.get(k) ?? []), p])
    }
  }
  for (const [k, list] of byFlight) {
    if (list.length > 1) {
      const shown = list[0].flights.find((f) => normaliseFlight(f) === k) ?? k
      warnings.push(
        `Same flight with different pickup times: ${list
          .map((p) => `${shown} ${p.groups.map((g) => g.name).join('/')} at ${timeText(p.minutes)}`)
          .join(', ')}. Check the flight numbers.`,
      )
    }
  }

  return {
    board: pickups.length
      ? { date: boardDate, notice: DEFAULT_NOTICE, noticeStrong: DEFAULT_NOTICE_STRONG, pickups }
      : null,
    dateFound: !!dateFromSheet,
    coloured: colours.some(Boolean),
    skipped,
    warnings,
    info,
    rowCount: rows.length,
  }
}
