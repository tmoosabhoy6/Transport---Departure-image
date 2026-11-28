import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Board } from './Board'
import { PickupCard } from './PickupCard'
import { copyText, downloadBlob, fileName, renderPng, sharePng } from './exporter'
import { CalendarNext, Download, Eye, FilePlus, History, MessageText, Plus, Share, X } from './icons'
import {
  type Board as BoardData,
  type Mode,
  type Pickup,
  addDays,
  clonePickup,
  longDate,
  newBoard,
  newPickup,
  pickupWarnings,
  sampleBoard,
  shortDate,
  todayISO,
  totalPax,
  whatsappText,
} from './model'
import {
  loadCurrent,
  loadGroupNames,
  loadHistory,
  pushHistory,
  rememberGroupNames,
  removeHistory,
  saveCurrent,
} from './storage'

type Toast = { msg: string; action?: { label: string; run: () => void } } | null

export default function App() {
  const today = todayISO()
  const [board, setBoard] = useState<BoardData>(() => loadCurrent() ?? newBoard())
  const [openId, setOpenId] = useState<string | null>(null)
  const [history, setHistory] = useState<BoardData[]>(loadHistory)
  const [showHistory, setShowHistory] = useState(false)
  const [names, setNames] = useState<string[]>(loadGroupNames)
  const [toast, setToast] = useState<Toast>(null)
  const [busy, setBusy] = useState<null | 'share' | 'png'>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLElement>(null)

  // ---------- autosave ----------
  useEffect(() => {
    saveCurrent(board)
    const t = setTimeout(() => setHistory(pushHistory(board)), 500)
    return () => clearTimeout(t)
  }, [board])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.action ? 8000 : 2600)
    return () => clearTimeout(t)
  }, [toast])

  const update = useCallback((patch: Partial<BoardData> | ((b: BoardData) => Partial<BoardData>)) => {
    setBoard((b) => ({ ...b, ...(typeof patch === 'function' ? patch(b) : patch), updatedAt: Date.now() }))
  }, [])

  const setPickups = (fn: (ps: Pickup[]) => Pickup[]) => update((b) => ({ pickups: fn(b.pickups) }))

  const warnings = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const p of board.pickups) m.set(p.id, pickupWarnings(p, board.pickups))
    return m
  }, [board.pickups])
  const warnCount = [...warnings.values()].reduce((s, w) => s + (w.length ? 1 : 0), 0)
  const grandPax = board.pickups.reduce((s, p) => s + totalPax(p), 0)

  // ---------- pickup actions ----------
  const addPickup = () => {
    const last = board.pickups[board.pickups.length - 1]
    const p = newPickup(last?.date ?? today)
    if (last) {
      p.airport = last.airport
      p.point = last.point
      p.meridiem = last.meridiem
    }
    setPickups((ps) => [...ps, p])
    setOpenId(p.id)
    requestAnimationFrame(() =>
      document.getElementById(`card-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    )
  }

  const movePickup = (i: number, dir: -1 | 1) =>
    setPickups((ps) => {
      const j = i + dir
      if (j < 0 || j >= ps.length) return ps
      const next = [...ps]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })

  const duplicatePickup = (i: number) => {
    const copy = clonePickup(board.pickups[i])
    setPickups((ps) => [...ps.slice(0, i + 1), copy, ...ps.slice(i + 1)])
    setOpenId(copy.id)
  }

  const deletePickup = (i: number) => {
    const gone = board.pickups[i]
    setPickups((ps) => ps.filter((p) => p.id !== gone.id))
    setToast({
      msg: `Deleted ${gone.flight.trim() || 'pickup'}`,
      action: { label: 'Undo', run: () => setPickups((ps) => [...ps.slice(0, i), gone, ...ps.slice(i)]) },
    })
  }

  // ---------- board actions ----------
  const replaceBoard = (b: BoardData, msg: string) => {
    setHistory(pushHistory(board))
    setBoard(b)
    setOpenId(null)
    setShowHistory(false)
    setToast({ msg })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const onNewBoard = () =>
    replaceBoard(
      newBoard({ mode: board.mode, date: board.date, notice: board.notice, noticeStrong: board.noticeStrong }),
      'New board started. The last one is in History.',
    )

  const onTomorrow = () =>
    replaceBoard(
      newBoard({
        mode: board.mode,
        date: addDays(board.date, 1),
        notice: board.notice,
        noticeStrong: board.noticeStrong,
        pickups: board.pickups.map((p) => clonePickup(p, 1)),
      }),
      `Copied to ${shortDate(addDays(board.date, 1))}. Check the times.`,
    )

  const onSample = () => {
    const s = sampleBoard()
    setNames(rememberGroupNames(s.pickups.flatMap((p) => p.groups.map((g) => g.name))))
    replaceBoard(s, 'Sample board loaded')
  }

  // ---------- export ----------
  const title = board.mode === 'departures' ? 'Departures' : 'Arrivals'
  const doExport = async (kind: 'share' | 'png') => {
    if (!boardRef.current || busy) return
    setBusy(kind)
    try {
      const blob = await renderPng(boardRef.current)
      const name = fileName(board)
      if (kind === 'png') {
        downloadBlob(blob, name)
        setToast({ msg: `Saved ${name}` })
      } else {
        const shareTitle = `${title} · ${longDate(board.date)}`
        const r = await sharePng(blob, name, shareTitle)
        if (r === 'downloaded') setToast({ msg: `Sharing isn't available here, so it downloaded ${name}` })
        if (r === 'needs-tap')
          setToast({ msg: 'Image is ready', action: { label: 'Share now', run: () => void sharePng(blob, name, shareTitle) } })
      }
    } catch (e) {
      console.error(e)
      setToast({ msg: 'The image could not be made. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  const onCopyText = async () => {
    const ok = await copyText(whatsappText(board))
    setToast({ msg: ok ? 'Text copied. Paste it under the image in WhatsApp.' : 'Could not copy the text' })
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 6v6" />
              <path d="M15 6v6" />
              <path d="M2 12h19.6" />
              <path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" />
              <circle cx="7" cy="18" r="2" />
              <path d="M9 18h5" />
              <circle cx="16" cy="18" r="2" />
            </svg>
          </span>
          <span className="brand-text">
            <b>Transport Barnamaj</b>
            <span>Karbala Moalla</span>
          </span>
        </div>
        <nav className="board-actions" aria-label="Board">
          <button type="button" className="btn btn-quiet" onClick={onNewBoard}>
            <FilePlus size={18} /> New board
          </button>
          <button type="button" className="btn btn-quiet" onClick={onTomorrow} disabled={!board.pickups.length}>
            <CalendarNext size={18} /> Duplicate as tomorrow
          </button>
          <button
            type="button"
            className={`btn btn-quiet${showHistory ? ' is-on' : ''}`}
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
          >
            <History size={18} /> History
          </button>
        </nav>
      </header>

      {showHistory && (
        <section className="history" aria-label="Recent boards">
          <div className="history-head">
            <h2>Recent boards</h2>
            <button type="button" className="icon-btn" onClick={() => setShowHistory(false)} aria-label="Close history">
              <X size={18} />
            </button>
          </div>
          {history.length === 0 ? (
            <p className="history-empty">Boards you make are kept here, the last 14 of them.</p>
          ) : (
            <ul>
              {history.map((h) => {
                const current = h.id === board.id
                return (
                  <li key={h.id} className={current ? 'is-current' : ''}>
                    <button
                      type="button"
                      className="history-open"
                      disabled={current}
                      onClick={() => replaceBoard({ ...h, updatedAt: Date.now() }, `Opened ${shortDate(h.date)}`)}
                    >
                      <b>
                        {h.mode === 'departures' ? 'Departures' : 'Arrivals'} · {shortDate(h.date)}
                      </b>
                      <span>
                        {h.pickups.length} pickups · {h.pickups.reduce((s, p) => s + totalPax(p), 0)} pax ·{' '}
                        {current ? 'open now' : `edited ${new Date(h.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`}
                      </span>
                    </button>
                    {!current && (
                      <button type="button" className="icon-btn" aria-label="Remove from history" onClick={() => setHistory(removeHistory(h.id))}>
                        <X size={16} />
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      <main className="layout">
        <div className="form-col">
          {/* ---------- board settings ---------- */}
          <section className="panel" aria-labelledby="settings-h">
            <h2 id="settings-h" className="panel-h">Board</h2>
            <div className="seg seg-wide" role="group" aria-label="Board type">
              {(['departures', 'arrivals'] as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`chip${board.mode === m ? ' is-on' : ''}`}
                  aria-pressed={board.mode === m}
                  onClick={() => update({ mode: m })}
                >
                  {m === 'departures' ? 'Departures' : 'Arrivals'}
                </button>
              ))}
            </div>
            <fieldset className="field">
              <legend>Board date</legend>
              <div className="row-wrap">
                <button type="button" className={`chip${board.date === today ? ' is-on' : ''}`} aria-pressed={board.date === today} onClick={() => update({ date: today })}>
                  Today
                </button>
                <button
                  type="button"
                  className={`chip${board.date === addDays(today, 1) ? ' is-on' : ''}`}
                  aria-pressed={board.date === addDays(today, 1)}
                  onClick={() => update({ date: addDays(today, 1) })}
                >
                  Tomorrow
                </button>
                <input className="input date-input" type="date" value={board.date} aria-label="Board date" onChange={(e) => e.target.value && update({ date: e.target.value })} />
              </div>
              <p className="field-out">Shows as “{longDate(board.date)}”</p>
            </fieldset>
            <div className="field">
              <label htmlFor="notice">Notice</label>
              <input id="notice" className="input" value={board.notice} onChange={(e) => update({ notice: e.target.value })} placeholder="Be at your pickup point" />
              <input
                className="input input-strong"
                value={board.noticeStrong}
                onChange={(e) => update({ noticeStrong: e.target.value })}
                placeholder="15 minutes early"
                aria-label="Notice, highlighted ending"
              />
              <p className="field-out">The second line shows in bold amber at the end.</p>
            </div>
          </section>

          {/* ---------- pickups ---------- */}
          <section className="panel panel-pickups" aria-labelledby="pickups-h">
            <div className="panel-head">
              <h2 id="pickups-h" className="panel-h">
                Pickups <span className="panel-count">{board.pickups.length}</span>
              </h2>
              <p className="panel-meta">
                <b>{grandPax}</b> pax
                {warnCount > 0 && <span className="meta-warn"> · {warnCount} to check</span>}
              </p>
            </div>

            {board.pickups.length === 0 ? (
              <div className="empty">
                <p>
                  Add each pickup with its time, flight and groups. The board sorts them by date and time and adds up the
                  pax for you.
                </p>
                <button type="button" className="btn btn-link" onClick={onSample}>
                  Load sample board
                </button>
              </div>
            ) : (
              <div className="cards">
                {board.pickups.map((p, i) => (
                  <div id={`card-${p.id}`} key={p.id} className="card-anchor">
                    <PickupCard
                      pickup={p}
                      index={i}
                      count={board.pickups.length}
                      mode={board.mode}
                      open={openId === p.id}
                      today={today}
                      warnings={warnings.get(p.id) ?? []}
                      onToggle={() => setOpenId((o) => (o === p.id ? null : p.id))}
                      onChange={(np) => setPickups((ps) => ps.map((x) => (x.id === np.id ? np : x)))}
                      onMove={(d) => movePickup(i, d)}
                      onDuplicate={() => duplicatePickup(i)}
                      onDelete={() => deletePickup(i)}
                      onGroupNamesUsed={(n) => setNames(rememberGroupNames(n))}
                    />
                  </div>
                ))}
              </div>
            )}

            <button type="button" className="btn btn-primary btn-add" onClick={addPickup}>
              <Plus size={20} /> Add pickup
            </button>
            {board.pickups.length > 0 && (
              <button type="button" className="btn btn-link sample-link" onClick={onSample}>
                Load sample board
              </button>
            )}
          </section>
        </div>

        {/* ---------- preview + export ---------- */}
        <aside className="preview-col" ref={previewRef} aria-label="Preview">
          <div className="preview-sticky">
            <div className="export-bar">
              <button type="button" className="btn btn-primary" onClick={() => doExport('share')} disabled={!!busy}>
                <Share size={18} /> {busy === 'share' ? 'Making image…' : 'Share'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => doExport('png')} disabled={!!busy}>
                <Download size={18} /> {busy === 'png' ? 'Making…' : 'Download PNG'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={onCopyText} disabled={!board.pickups.length}>
                <MessageText size={18} /> Copy text
              </button>
            </div>
            <ScaledPreview>
              <Board ref={boardRef} board={board} />
            </ScaledPreview>
          </div>
        </aside>
      </main>

      {/* mobile: export always in reach */}
      <div className="dock" role="toolbar" aria-label="Export">
        <button type="button" className="btn btn-secondary" onClick={() => previewRef.current?.scrollIntoView({ behavior: 'smooth' })}>
          <Eye size={18} /> Preview
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCopyText} disabled={!board.pickups.length} aria-label="Copy WhatsApp text">
          <MessageText size={18} /> Text
        </button>
        <button type="button" className="btn btn-primary" onClick={() => doExport('share')} disabled={!!busy}>
          <Share size={18} /> {busy ? 'Making…' : 'Share'}
        </button>
      </div>

      <datalist id="group-names">
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      <div className="toast-region" aria-live="polite">
        {toast && (
          <div className="toast">
            <span>{toast.msg}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.run()
                  setToast(null)
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** Shows the 1080px board scaled down to the column width, without touching the board's own layout. */
function ScaledPreview({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)
  const [h, setH] = useState(0)

  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => {
      if (!outer.current || !inner.current) return
      const s = outer.current.clientWidth / 1080
      setScale(s)
      setH(inner.current.offsetHeight * s)
    })
    if (outer.current) ro.observe(outer.current)
    if (inner.current) ro.observe(inner.current)
    return () => ro.disconnect()
  }, [])

  return (
    <div className="preview-frame" ref={outer} style={{ height: h || undefined }}>
      <div className="preview-inner" ref={inner} style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  )
}
