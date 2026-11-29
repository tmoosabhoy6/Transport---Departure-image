# Transport Barnamaj · Karbala Moalla

Makes the daily **Departures** board for the Faiz Husaini Karbala transport team as a 1080px-wide PNG to post in the WhatsApp group, plus a short text version to paste under it.

Live: https://transport-barnamaj.tmoosabhoy6.workers.dev

![Sample board](docs/sample-departures-2026-11-29.png)

## Using it

1. In the Google Sheet, select the Departures section from the `مغادرة 29/11/2026` date line down to the last row (header row included) and copy it. Copy from Google Sheets in a web browser so the row colours come along (see below).
2. Open the app and tap **Paste from clipboard** (or press and hold in the box and tap Paste). The board is made straight away. There is nothing to type.
   - **Or tap Upload a screenshot** and pick a screenshot of the same section (date line, header and rows). It takes about 10 seconds. The rows it read appear in the box, so check them against the sheet and fix any row there. Pasting a copied screenshot into the box works too.
3. **Share** sends the PNG to WhatsApp on a phone (it downloads where sharing isn't supported). **Download PNG** saves `departures-2026-11-29.png`. **Copy text** copies one line per pickup to paste under the image.

The last paste is kept, so reopening the app shows the same board. **Try it with the 29 November example** loads the sample rows.

### How the sheet is read

| Sheet | Board |
| --- | --- |
| `مغادرة 29/11/2026` line | board date |
| GROUP (`Najmi/Shahi`) | group labels, uppercased. One group in the row shows its PAX on the label; several groups share the row's PAX, so their labels show names only |
| PAX | total pax for the pickup (sum of its rows) |
| ROUTE `BA` / `NA` | Baghdad Airport / Najaf Airport |
| FLIGHT | flight number (`TK0843` shows as `TK 0843`) |
| TIME | flight time, used to work out the pickup date |
| Arabic note (any column) | vehicle and pickup time, e.g. `باص + استاركس مغادرة الى مطار بغداد الساعة 8:00 اليوم بالليل` → Bus + StarX, 8:00 PM |
| PICKUP TIME | used instead of the note's time when filled |
| ACCOMODATION | pickup point: `Faiz` / `فيض` → Faiz; empty → Al Emara |
| VEHICLE | used instead of the note's vehicle when filled |

- Part-of-day words set AM/PM: `صباحا` / `بالفجر` → AM, `عصرا` / `مساء` → PM, `بالليل` → PM (but `12:00 بالليل` is midnight).
- Only the first time in the note counts (`… وواحد باص مرجع الساعة 3:00 بالفجر` is ignored).
- The pickup date is the last time that clock time happens before the flight on the board date, so 10:00 PM for a 4:20 AM flight lands the night before.
- **Rows filled with the same colour in the sheet leave together**, even on different flights. On 30/11 the two green rows (Havra/Huseni on MS 628 with the coaster note, and FH UK on PC 657 with no note) become one 10:00 PM coaster pickup for 16 pax, shown as `MS 628 + PC 657`. A coloured row with no note takes the time and vehicle of its colour. If rows of one colour have notes with different pickup times, they are not joined and **Check these** says so.
- Rows on the same flight and pickup time become one pickup. A row with no note joins the other row on its flight (Golden joins SNS on TK 803).
- A screenshot is read by a Workers AI vision model (`@cf/thinkingmachines/inkling-2-small`), which returns each row, its Arabic note and its fill colour as a name (`colour:green`). Rows with the same colour name leave together, just like with a paste.
- The colours only come with the HTML copy that Google Sheets puts on the clipboard. A plain-text paste has none, so rows that rely on their colour are left off with "No transport note" and the app says the colours are missing.
- Rows whose note has no pickup time (for example `ذهب الى بغداد بدون علم ادارة المواصلات`) are left off the board and listed under **Left off the board**.
- **Check these** lists the same flight at different pickup times, empty PAX, and missing vehicle or airport.
- Days that are today show as "Tonight · …" with a moon. To test on another date, add `?today=2026-11-28` to the URL.

## Run locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

The static site lands in `dist/`. It uses relative paths, so it works at a domain root or a sub-path.

## Deploy

**Cloudflare Pages**: build command `npm run build`, output directory `dist`. Or from your machine:

```bash
npm run deploy:pages
```

**Cloudflare Worker (how the live site is deployed)**: uploads `dist/` as one Worker with the files embedded, plus the `/api/read-image` route with Workers AI bound as `AI`, using only an API token (it needs Workers AI permission):

```bash
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run deploy:worker
```

Screenshot upload needs the Worker. On Cloudflare Pages, Vercel, GitHub Pages or `npm run dev`, pasting works but **Upload a screenshot** shows an error.

**Vercel**: import the repo, framework preset "Vite", output `dist`.

**GitHub Pages**: build, then publish `dist/` (for example with `actions/upload-pages-artifact` + `actions/deploy-pages`).

## How it's built

Vite + React + TypeScript. The only server code is the small `/api/read-image` route on the Worker. Dependencies: `react`, `react-dom`, `modern-screenshot` (DOM → PNG) and Inter, self-hosted from `@fontsource-variable/inter` in `src/fonts/`. "Inter Display" is the same variable font read at its display optical size, and the export waits for `document.fonts.ready` so the PNG always has the right fonts.

| File | What it does |
| --- | --- |
| `src/Board.tsx`, `src/board.css` | The board image. Colours are CSS variables in `:root` in `board.css`. |
| `src/sheet.ts` | Reads the pasted sheet rows and Arabic notes into pickups |
| `src/clipboardHtml.ts` | Turns the HTML table Google Sheets puts on the clipboard into the same rows, plus each row's fill colour (a last `colour:#6aa84f` cell) |
| `src/App.tsx`, `src/app.css` | Paste screen, read-back and live preview |
| `src/model.ts` | Board data, dates, sorting, WhatsApp text |
| `src/sampleSheet.ts` | The 29 November example rows |
| `src/exporter.ts` | PNG render, share, download, clipboard |
| `src/storage.ts` | Keeps the last paste |
| `src/imageRead.ts` | Upload a screenshot: shrinks it, sends it to `/api/read-image`, turns the rows it gets back into sheet text |
| `worker/api.js` | `/api/read-image` on the Worker: reads the screenshot with Workers AI (`env.AI`) |
