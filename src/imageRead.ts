// "Upload a screenshot": the image goes to /api/read-image (Workers AI, see worker/api.js),
// which returns the table as rows. They become the same tab-separated text a paste gives,
// with the row colour as a last "colour:green" cell, so sheet.ts reads both the same way.

export interface ImageRow {
  tour?: string
  group?: string
  pax?: string
  route?: string
  flight?: string
  vehicle?: string
  time?: string
  pickup?: string
  note?: string
  accom?: string
  fill?: string
}

const MAX_SIDE = 2400 // keeps small Arabic text legible while keeping uploads quick

/** Downscale very large photos and re-encode as JPEG; screenshots usually pass through at full size. */
async function toDataUrl(file: Blob): Promise<string> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    return canvas.toDataURL('image/jpeg', 0.92)
  } catch {
    // formats the browser can't draw (e.g. HEIC on some phones): send as is
    return await new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(new Error('The image could not be opened'))
      r.readAsDataURL(file)
    })
  }
}

const clean = (v: unknown) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim()

/** The model's rows → sheet text (date line, header, one line per row). */
export function imageRowsToText(date: string, rows: ImageRow[]): string {
  const lines = [
    `\tمغادرة ${clean(date)}`,
    ['Tour ID', 'GROUP', 'PAX', 'ROUTE', 'FLIGHT', 'VEHICLE', 'TIME', 'PICKUP TIME', 'QTY', 'ACCOMODATION'].join('\t'),
  ]
  for (const r of rows) {
    const cells = [r.tour, r.group, r.pax, r.route, r.flight, r.vehicle, r.time, r.pickup, r.note, r.accom].map(clean)
    if (!cells[1] && !cells[4]) continue // no group and no flight: not a data row
    const fill = clean(r.fill).toLowerCase()
    if (fill && !/^(none|white|no|transparent|-)$/.test(fill)) cells.push(`colour:${fill}`)
    lines.push(cells.join('\t'))
  }
  return lines.join('\n')
}

export async function readImage(file: Blob): Promise<string> {
  const image = await toDataUrl(file)
  let res: Response
  try {
    res = await fetch('api/read-image', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image }),
    })
  } catch {
    throw new Error('No connection. Check the internet and try again.')
  }
  const data = (await res.json().catch(() => null)) as { date?: string; rows?: ImageRow[]; error?: string } | null
  if (!res.ok || !data?.rows) throw new Error(data?.error || `The image could not be read (${res.status}).`)
  if (!data.rows.length) throw new Error('No rows were found in the image.')
  return imageRowsToText(data.date ?? '', data.rows)
}
