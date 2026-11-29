import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Board } from './Board'
import { htmlTableToText } from './clipboardHtml'
import { readImage } from './imageRead'
import { copyText, downloadBlob, fileName, renderPng, sharePng } from './exporter'
import { Alert, Download, Eye, ImageIcon, MessageText, Share, X } from './icons'
import { longDate, todayISO, whatsappText } from './model'
import { SAMPLE_SHEET } from './sampleSheet'
import { parseSheet } from './sheet'
import { loadPaste, savePaste } from './storage'

type Toast = { msg: string; action?: { label: string; run: () => void } } | null

export default function App() {
  const today = todayISO()
  const [text, setText] = useState(loadPaste)
  const [toast, setToast] = useState<Toast>(null)
  const [busy, setBusy] = useState<null | 'share' | 'png'>(null)
  const [reading, setReading] = useState(false)
  const [fromImage, setFromImage] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)

  const result = useMemo(() => parseSheet(text, today), [text, today])
  const board = result.board

  useEffect(() => savePaste(text), [text])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.action ? 8000 : 2800)
    return () => clearTimeout(t)
  }, [toast])

  const showPreview = () =>
    requestAnimationFrame(() => {
      if (window.matchMedia('(max-width: 959px)').matches) previewRef.current?.scrollIntoView({ behavior: 'smooth' })
    })

  const applyPaste = (t: string, image = false) => {
    setText(t)
    setFromImage(image)
    if (parseSheet(t, today).board) showPreview()
  }

  const readScreenshot = async (file: Blob) => {
    if (reading) return
    setReading(true)
    try {
      applyPaste(await readImage(file), true)
    } catch (e) {
      setToast({ msg: e instanceof Error ? e.message : 'The image could not be read. Try again.' })
    } finally {
      setReading(false)
    }
  }

  const pasteFromClipboard = async () => {
    try {
      const t = await readClipboard()
      if (t instanceof Blob) return void readScreenshot(t)
      if (!t.trim()) {
        setToast({ msg: 'The clipboard is empty. Copy the rows in the sheet first.' })
        return
      }
      applyPaste(t)
    } catch {
      areaRef.current?.focus()
      setToast({ msg: 'Press and hold in the box, then tap Paste.' })
    }
  }

  const doExport = async (kind: 'share' | 'png') => {
    if (!board || !boardRef.current || busy) return
    setBusy(kind)
    try {
      const blob = await renderPng(boardRef.current)
      const name = fileName(board)
      if (kind === 'png') {
        downloadBlob(blob, name)
        setToast({ msg: `Saved ${name}` })
      } else {
        const title = `Departures · ${longDate(board.date)}`
        const r = await sharePng(blob, name, title)
        if (r === 'downloaded') setToast({ msg: `Sharing isn't available here, so it downloaded ${name}` })
        if (r === 'needs-tap')
          setToast({ msg: 'Image is ready', action: { label: 'Share now', run: () => void sharePng(blob, name, title) } })
      }
    } catch (e) {
      console.error(e)
      setToast({ msg: 'The image could not be made. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  const onCopyText = async () => {
    if (!board) return
    const ok = await copyText(whatsappText(board))
    setToast({ msg: ok ? 'Text copied. Paste it under the image in WhatsApp.' : 'Could not copy the text' })
  }

  const totalPax = board?.pickups.reduce((s, p) => s + p.pax, 0) ?? 0
  const hasText = text.trim().length > 0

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
            <span>Karbala Moalla · Departures</span>
          </span>
        </div>
      </header>

      <main className="layout">
        <div className="form-col">
          <section className="panel" aria-labelledby="paste-h">
            <div className="panel-head">
              <h2 id="paste-h" className="panel-h">
                Paste from the sheet
              </h2>
              {hasText && (
                <button type="button" className="btn btn-quiet" onClick={() => applyPaste('')}>
                  <X size={16} /> Clear
                </button>
              )}
            </div>
            <p className="lede">
              In the Google Sheet, select the Departures section from the <span dir="rtl" lang="ar">مغادرة</span> date line
              down to the last row, copy it, and paste it here. Or upload a screenshot of that section. The board is made
              from it straight away.
            </p>
            <div className="paste-actions">
              <button type="button" className="btn btn-primary btn-paste" onClick={pasteFromClipboard} disabled={reading}>
                Paste from clipboard
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-paste"
                onClick={() => fileRef.current?.click()}
                disabled={reading}
                aria-busy={reading}
              >
                <ImageIcon size={18} /> {reading ? 'Reading the screenshot…' : 'Upload a screenshot'}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void readScreenshot(f)
                }}
              />
            </div>
            {reading && (
              <p className="reading" role="status">
                Reading the rows, notes and colours from the image. This takes about 10 seconds.
              </p>
            )}
            <textarea
              ref={areaRef}
              className="input paste-area"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const img = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
                if (img && !e.clipboardData.getData('text/plain')) {
                  e.preventDefault()
                  void readScreenshot(img)
                  return
                }
                // the HTML copy keeps the sheet's row colours; plain text doesn't
                const t = htmlTableToText(e.clipboardData.getData('text/html')) ?? e.clipboardData.getData('text/plain')
                if (t) {
                  e.preventDefault()
                  applyPaste(t)
                }
              }}
              placeholder="…or press and hold here and tap Paste"
              aria-label="Sheet rows"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              wrap="off"
            />
            {!hasText && (
              <button type="button" className="btn btn-link example-link" onClick={() => applyPaste(SAMPLE_SHEET)}>
                Try it with the 29 November example
              </button>
            )}
          </section>

          {hasText && (
            <section className="panel" aria-labelledby="read-h">
              <h2 id="read-h" className="panel-h">
                What was read
              </h2>
              {board ? (
                <p className="summary">
                  <b>{board.pickups.length}</b> pickups · <b>{totalPax}</b> pax for <b>{longDate(board.date)}</b>
                  <span className="summary-sub">
                    from {result.rowCount} sheet rows
                    {result.skipped.length > 0 && `, ${result.skipped.length} left off the board`}
                  </span>
                </p>
              ) : (
                <p className="summary">
                  No pickups found. Copy the whole section, including the header row with Tour ID, GROUP, PAX and FLIGHT.
                </p>
              )}

              {fromImage && board && (
                <p className="note note-warn">
                  <Alert size={16} /> Read from a screenshot. Check the groups, PAX and times against the sheet before
                  sharing. You can fix any row in the box above.
                </p>
              )}

              {!result.dateFound && board && (
                <p className="note note-warn">
                  <Alert size={16} /> No <span dir="rtl" lang="ar">مغادرة</span> date line was pasted, so the board is
                  dated tomorrow. Include the date line to fix it.
                </p>
              )}

              {result.skipped.length > 0 && (
                <div className="block">
                  <h3>Left off the board</h3>
                  <ul className="skips">
                    {result.skipped.map((s) => (
                      <li key={s.row}>
                        <p>
                          <b>{s.groups || '?'}</b> {s.flight && <span className="dim">· {s.flight}</span>}
                          <span className="dim"> · row {s.row}</span>
                        </p>
                        <p className="skip-reason">{s.reason}</p>
                        {s.note && (
                          <p className="skip-note" dir="rtl" lang="ar">
                            {s.note}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                  {!result.coloured && result.skipped.some((s) => !s.note) && (
                    <p className="skip-reason">
                      This paste has no cell colours, so a row without a note can only join a row on its own flight.
                      Copy from Google Sheets in a web browser to keep the colours: rows of one colour leave together.
                    </p>
                  )}
                </div>
              )}

              {result.warnings.length > 0 && (
                <div className="block">
                  <h3>Check these</h3>
                  <ul className="warnings">
                    {result.warnings.map((w) => (
                      <li key={w}>
                        <Alert size={16} />
                        {w}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.info.length > 0 && (
                <ul className="infos">
                  {result.info.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <aside className={`preview-col${board ? '' : ' is-empty'}`} ref={previewRef} aria-label="Board">
          <div className="preview-sticky">
            <div className="export-bar">
              <button type="button" className="btn btn-primary" onClick={() => doExport('share')} disabled={!board || !!busy}>
                <Share size={18} /> {busy === 'share' ? 'Making image…' : 'Share'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => doExport('png')} disabled={!board || !!busy}>
                <Download size={18} /> {busy === 'png' ? 'Making…' : 'Download PNG'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={onCopyText} disabled={!board}>
                <MessageText size={18} /> Copy text
              </button>
            </div>
            {board ? (
              <ScaledPreview>
                <Board ref={boardRef} board={board} />
              </ScaledPreview>
            ) : (
              <div className="preview-empty">
                <p>The board appears here once you paste the sheet rows.</p>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* phones: the main actions stay in reach */}
      {board && (
        <div className="dock" role="toolbar" aria-label="Actions">
            <button type="button" className="btn btn-secondary" onClick={() => previewRef.current?.scrollIntoView({ behavior: 'smooth' })}>
              <Eye size={18} /> Board
            </button>
            <button type="button" className="btn btn-secondary" onClick={onCopyText} aria-label="Copy WhatsApp text">
              <MessageText size={18} /> Text
            </button>
            <button type="button" className="btn btn-primary" onClick={() => doExport('share')} disabled={!!busy}>
              <Share size={18} /> {busy ? 'Making…' : 'Share'}
            </button>
        </div>
      )}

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

/** Clipboard as sheet text: the HTML table (with row colours) when there is one, else plain text,
 *  or the image itself when only a screenshot was copied. */
async function readClipboard(): Promise<string | Blob> {
  if (navigator.clipboard.read) {
    try {
      const items = await navigator.clipboard.read()
      const textual = items.some((i) => i.types.includes('text/html') || i.types.includes('text/plain'))
      if (!textual) {
        for (const item of items) {
          const type = item.types.find((t) => t.startsWith('image/'))
          if (type) return await item.getType(type)
        }
      }
      for (const item of items) {
        if (!item.types.includes('text/html')) continue
        const t = htmlTableToText(await (await item.getType('text/html')).text())
        if (t) return t
      }
      for (const item of items) {
        if (item.types.includes('text/plain')) return await (await item.getType('text/plain')).text()
      }
      return ''
    } catch {
      /* fall through to readText (Firefox, or read() refused) */
    }
  }
  return navigator.clipboard.readText()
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
