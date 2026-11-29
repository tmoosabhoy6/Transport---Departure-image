// POST /api/read-image: reads a screenshot of the Departures section with Workers AI.
// Body: { image: "data:image/jpeg;base64,..." }  →  { date, rows: [...] } or { error }
// Bundled into the Worker by scripts/deploy-cf-worker.mjs, which binds Workers AI as env.AI.

const MODEL = '@cf/thinkingmachines/inkling-2-small'
const MAX_BYTES = 8 * 1024 * 1024

const PROMPT = `This is a screenshot of the Departures section of a transport table from a Google Sheet. Read every data row exactly.
Return only JSON, no prose:
{"date":"<the date in the title line, DD/MM/YYYY>","rows":[{"tour":"","group":"","pax":"","route":"","flight":"","vehicle":"","time":"","pickup":"","note":"","accom":"","fill":""}]}
- One object per data row, top to bottom. Skip header rows and empty rows.
- tour, group, pax, route, flight, vehicle, time: the "Tour ID", "GROUP", "PAX", "ROUTE", "FLIGHT", "VEHICLE" and "TIME" columns.
- pickup: the "PICKUP TIME" column. accom: the "ACCOMODATION" column if there is one.
- note: the Arabic text in the row (usually the QTY column), copied exactly, character for character. Empty string if there is none.
- fill: the row's background colour as a plain colour name such as "green", "light blue", "yellow" or "orange", or "none" for white. Rows that look the same colour must get the same name.
- Copy times exactly as written, e.g. "04:20 AM". Use "" for a blank cell. Never move a value into another column.`

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

/** The first {...} block in the model's reply (it sometimes wraps JSON in a code fence). */
function parseReply(text) {
  const s = String(text ?? '')
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try {
    return JSON.parse(s.slice(a, b + 1))
  } catch {
    return null
  }
}

export async function readImage(request, env) {
  if (request.method !== 'POST') return json({ error: 'Use POST' }, 405)
  // browsers on other sites may not use this endpoint
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'Not allowed' }, 403)
  if (!env.AI) return json({ error: 'Image reading is not set up on this server' }, 501)

  const length = Number(request.headers.get('content-length') || 0)
  if (length > MAX_BYTES) return json({ error: 'The image is too large' }, 413)
  let image
  try {
    image = (await request.json()).image
  } catch {
    return json({ error: 'Send the image as JSON' }, 400)
  }
  if (typeof image !== 'string' || !/^data:image\/(png|jpe?g|webp|gif);base64,/.test(image) || image.length > MAX_BYTES)
    return json({ error: 'That file is not an image' }, 400)

  let out
  try {
    out = await env.AI.run(MODEL, {
      max_tokens: 6000,
      temperature: 0,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: image } },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    })
  } catch (e) {
    return json({ error: `The image reader failed: ${e?.message || e}` }, 502)
  }
  const text = out?.response ?? out?.choices?.[0]?.message?.content
  const data = typeof text === 'object' && text ? text : parseReply(text)
  if (!data || !Array.isArray(data.rows)) return json({ error: 'No table could be read from the image' }, 422)
  return json({ date: String(data.date ?? ''), rows: data.rows })
}
