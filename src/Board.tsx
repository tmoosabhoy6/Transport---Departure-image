import { forwardRef, Fragment } from 'react'
import { AlarmClock, Bus, MapPin, Moon, Plane, Sun } from './icons'
import {
  type Board as BoardData,
  groupByDay,
  hasTime,
  longDate,
  namedGroups,
  timeLabel,
  todayISO,
  totalPax,
  vehicleLabel,
} from './model'

function airportTone(name: string) {
  const n = name.toLowerCase()
  if (n.includes('baghdad')) return 'is-sky'
  if (n.includes('najaf')) return 'is-rose'
  return ''
}

function Place({ name }: { name: string }) {
  const trimmed = name.trim()
  return <b className={`b-place${/^faiz\b/i.test(trimmed) ? ' is-amber' : ''}`}>{trimmed || '—'}</b>
}

/** The rendered board. Fixed 1080px wide; the PNG export captures exactly this node. */
export const Board = forwardRef<HTMLDivElement, { board: BoardData }>(function Board({ board }, ref) {
  const today = todayISO()
  const days = groupByDay(board.pickups)
  const arrivals = board.mode === 'arrivals'
  const rows = days.flatMap((d) => [{ kind: 'day' as const, d }, ...d.items.map((p) => ({ kind: 'pickup' as const, p }))])

  return (
    <div className="board" ref={ref}>
      <header className="b-head">
        <h1 className="b-title font-display">{arrivals ? 'Arrivals' : 'Departures'}</h1>
        <p className="b-date">{longDate(board.date)}</p>
      </header>

      {(board.notice.trim() || board.noticeStrong.trim()) && (
        <div className="b-notice">
          <AlarmClock className="b-notice-icon" size={44} sw={2.25} />
          <p>
            {board.notice.trim()} {board.noticeStrong.trim() && <strong>{board.noticeStrong.trim()}</strong>}
          </p>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="b-empty">No pickups yet</p>
      ) : (
        <ol className="b-timeline">
          {rows.map((r, i) => {
            const pos = `${i === 0 ? ' is-first' : ''}${i === rows.length - 1 ? ' is-last' : ''}`
            if (r.kind === 'day') {
              const tonight = r.d.date === today
              const Icon = tonight ? Moon : Sun
              return (
                <li key={`d-${r.d.date}`} className={`b-day${pos}`}>
                  <span className="b-rail">
                    <span className="b-day-icon">
                      <Icon size={28} sw={2.25} />
                    </span>
                  </span>
                  <h2 className="b-day-label">
                    {tonight && <span className="b-tonight">Tonight · </span>}
                    {longDate(r.d.date)}
                  </h2>
                </li>
              )
            }
            const p = r.p
            const groups = namedGroups(p)
            const vehicle = vehicleLabel(p)
            const pax = totalPax(p)
            return (
              <li key={p.id} className={`b-pickup${pos}`}>
                <span className="b-rail">
                  <span className="b-dot" />
                </span>
                <div className="b-time">
                  <span className="b-clock font-display">{timeLabel(p)}</span>
                  <span className="b-mer">{hasTime(p) ? p.meridiem : ''}</span>
                </div>
                <div className="b-body">
                  {groups.length > 0 && (
                    <ul className="b-groups">
                      {groups.map((g) => (
                        <li key={g.id} className="b-chip">
                          <span>{g.name.trim() || '?'}</span>
                          {g.pax ? <span className="b-chip-pax">{g.pax}</span> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="b-line">
                    <MapPin className="b-ico" size={34} />
                    <span>
                      {arrivals ? 'To' : 'From'} <Place name={p.point} />
                    </span>
                  </p>
                  <p className="b-line">
                    <Bus className="b-ico" size={34} />
                    <span>
                      {vehicle && (
                        <>
                          {vehicle}
                          <span className="b-sep"> · </span>
                        </>
                      )}
                      <b className="b-num">{pax}</b> pax
                    </span>
                  </p>
                  <p className="b-line">
                    <Plane className="b-ico" size={34} />
                    <span>
                      <b className={`b-airport ${airportTone(p.airport)}`}>{p.airport.trim() || 'Airport TBC'}</b>
                      {p.flight.trim() && (
                        <Fragment>
                          <span className="b-sep"> · </span>
                          <b className="b-num">{p.flight.trim()}</b>
                        </Fragment>
                      )}
                    </span>
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <footer className="b-foot">
        Transport <span className="b-foot-dot">·</span> Karbala Moalla
      </footer>
    </div>
  )
})
