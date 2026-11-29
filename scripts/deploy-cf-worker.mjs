// Deploy dist/ to Cloudflare as one Worker with the static files embedded as modules,
// plus the /api/read-image route (worker/api.js) with Workers AI bound as env.AI.
// Needs only an API token (no asset-upload session), so it works from CI or locked-down shells.
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/deploy-cf-worker.mjs [worker-name]
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, extname } from 'node:path'

const NAME = process.argv[2] || 'transport-barnamaj'
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID
const TOKEN = process.env.CLOUDFLARE_API_TOKEN
if (!ACCOUNT || !TOKEN) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN')

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.json': 'application/json',
}
const TEXT = new Set(['.html', '.js', '.css', '.svg', '.json'])

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const files = walk('dist')

const form = new FormData()
const imports = []
const table = []
files.forEach((f, i) => {
  const ext = extname(f)
  const text = TEXT.has(ext)
  const mod = `f${i}.${text ? 'txt' : 'bin'}`
  const path = '/' + relative('dist', f).split('\\').join('/')
  form.append(mod, new Blob([readFileSync(f)], { type: text ? 'text/plain' : 'application/octet-stream' }), mod)
  imports.push(`import f${i} from './${mod}'`)
  table.push(`  ${JSON.stringify(path)}: [f${i}, ${JSON.stringify(TYPES[ext] || 'application/octet-stream')}]`)
})

form.append('api.js', new Blob([readFileSync('worker/api.js')], { type: 'application/javascript+module' }), 'api.js')

const worker = `${imports.join('\n')}
import { readImage } from './api.js'
const FILES = {
${table.join(',\n')}
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname.endsWith('/api/read-image')) return readImage(request, env)
    let path = url.pathname === '/' ? '/index.html' : url.pathname
    let hit = FILES[path]
    if (!hit && !/\\.[a-z0-9]+$/i.test(path)) { path = '/index.html'; hit = FILES[path] }
    if (!hit) return new Response('Not found', { status: 404 })
    const headers = {
      'content-type': hit[1],
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    }
    return new Response(request.method === 'HEAD' ? null : hit[0], { headers })
  },
}
`
form.append('worker.js', new Blob([worker], { type: 'application/javascript+module' }), 'worker.js')
form.append('metadata', JSON.stringify({ main_module: 'worker.js', compatibility_date: '2026-11-01', bindings: [{ type: 'ai', name: 'AI' }] }))

const api = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/workers`
const auth = { Authorization: `Bearer ${TOKEN}` }
const up = await fetch(`${api}/scripts/${NAME}`, { method: 'PUT', headers: auth, body: form }).then((r) => r.json())
if (!up.success) throw new Error(JSON.stringify(up.errors))
const sub = await fetch(`${api}/scripts/${NAME}/subdomain`, {
  method: 'POST',
  headers: { ...auth, 'content-type': 'application/json' },
  body: JSON.stringify({ enabled: true, previews_enabled: false }),
}).then((r) => r.json())
if (!sub.success) throw new Error(JSON.stringify(sub.errors))
const acct = await fetch(`${api}/subdomain`, { headers: auth }).then((r) => r.json())
console.log(`Deployed ${files.length} files → https://${NAME}.${acct.result.subdomain}.workers.dev`)
