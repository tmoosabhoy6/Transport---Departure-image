// Google Sheets copies a selection as an HTML table as well as plain text. The HTML keeps the
// cell fill colours, which the plain text loses. The transport team colours rows that leave
// together (even on different flights) the same, so we keep each row's colour.
//
// The table becomes the same tab-separated text the plain copy gives, with one extra last cell
// on coloured rows: "colour:#6aa84f". sheet.ts reads that cell and takes it out again.

// the colour is a hex fill from the HTML copy, or a colour name read from a screenshot ("light blue")
export const COLOUR_CELL = /^colou?r:\s*(#[0-9a-f]{6}|[a-z][a-z -]{0,30})$/i

/** "#CFE2F3", "#fff", "rgb(207, 226, 243)" → "#cfe2f3"; white, transparent or unreadable → null */
export function normaliseColour(raw: string | null | undefined): string | null {
  if (!raw) return null
  const s = raw.trim().toLowerCase()
  let rgb: number[] | null = null
  let m: RegExpMatchArray | null
  if ((m = s.match(/^#([0-9a-f]{6})$/))) rgb = [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16))
  else if ((m = s.match(/^#([0-9a-f]{3})$/))) rgb = [0, 1, 2].map((i) => parseInt(m![1][i] + m![1][i], 16))
  else if ((m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/))) {
    const alpha = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    if (alpha === 0) return null
    rgb = [m[1], m[2], m[3]].map(Number)
  }
  if (!rgb) return null
  if (rgb.every((c) => c >= 248)) return null // white (and near-white) is "no colour"
  return '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('')
}

function cellColour(el: Element): string | null {
  const style = el.getAttribute('style') ?? ''
  const m = style.match(/background(?:-color)?\s*:\s*([^;]+)/i)
  return normaliseColour(m ? m[1].replace(/!important/i, '').trim().split(/\s+(?![^(]*\))/)[0] : el.getAttribute('bgcolor'))
}

function cellText(el: Element): string {
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('br').forEach((br) => br.replaceWith(' '))
  return (copy.textContent ?? '').replace(/[\t\r\n\u00a0]+/g, ' ').replace(/ {2,}/g, ' ').trim()
}

/**
 * The first table in copied HTML → tab-separated text, with "colour:#rrggbb" appended to rows
 * where one fill colour covers at least half the row's cells. Returns null when there is no table.
 */
export function htmlTableToText(html: string): string | null {
  if (!html || !/<table/i.test(html)) return null
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const table = doc.querySelector('table')
  if (!table) return null

  // lay the cells out on a grid, honouring merged cells (colspan / rowspan)
  const grid: { text: string; colour: string | null }[][] = []
  const trs = [...table.querySelectorAll('tr')].filter((tr) => tr.closest('table') === table)
  trs.forEach((tr, r) => {
    grid[r] ??= []
    const rowColour = cellColour(tr)
    let c = 0
    for (const td of [...tr.children].filter((e) => /^t[dh]$/i.test(e.tagName))) {
      while (grid[r][c]) c++
      const span = Math.max(1, Number(td.getAttribute('colspan')) || 1)
      const down = Math.max(1, Number(td.getAttribute('rowspan')) || 1)
      const colour = cellColour(td) ?? rowColour
      for (let dr = 0; dr < down; dr++) {
        grid[r + dr] ??= []
        for (let dc = 0; dc < span; dc++) {
          grid[r + dr][c + dc] = { text: dr === 0 && dc === 0 ? cellText(td) : '', colour }
        }
      }
      c += span
    }
  })

  const width = Math.max(0, ...grid.map((r) => r.length))
  const lines = grid.map((row) => {
    const cells = Array.from({ length: width }, (_, i) => row[i] ?? { text: '', colour: null })
    const counts = new Map<string, number>()
    for (const cell of cells) if (cell.colour) counts.set(cell.colour, (counts.get(cell.colour) ?? 0) + 1)
    const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1])
    const texts = cells.map((x) => x.text)
    if (top && top[1] * 2 >= width && texts.some(Boolean)) texts.push(`colour:${top[0]}`)
    return texts.join('\t')
  })
  return lines.join('\n')
}
