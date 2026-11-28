# Transport Barnamaj · Karbala Moalla

Makes the daily **Departures / Arrivals** board for the Faiz Husaini Karbala transport team as a 1080px-wide PNG to post in the WhatsApp group, plus a short text version to paste under it.

Live: https://transport-barnamaj.tmoosabhoy6.workers.dev

![Sample board](docs/sample-departures-2026-11-29.png)

## Using it

1. **Board**: pick Departures or Arrivals, the board date, and the notice (the second notice line shows in bold amber).
2. **Add pickup** for each pickup: date, time, flight, airport, pickup point, vehicle(s) and groups with pax. Pax totals are added up for you. Group names are remembered and suggested next time.
3. Amber notes on a card are warnings, not errors: missing time, flight or groups, and the same flight number with different pickup times (`TK 843` and `TK 0843` count as the same flight).
4. **Share** sends the PNG straight to WhatsApp on a phone (it downloads instead where sharing isn't supported). **Download PNG** saves `departures-2026-11-29.png`. **Copy text** copies one line per pickup to paste under the image, so names are searchable in WhatsApp.

Everything is saved in the browser as you type. **New board** clears the pickups but keeps the settings, **Duplicate as tomorrow** copies the pickups one day later, and **History** keeps the last 14 boards. **Load sample board** loads the acceptance-test board.

Days that are today show as "Tonight · …" with a moon. To test on another date, add `?today=2026-11-28` to the URL.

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

**Cloudflare Worker (how the live site is deployed)**: uploads `dist/` as one Worker with the files embedded, using only an API token:

```bash
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run deploy:worker
```

**Vercel**: import the repo, framework preset "Vite", output `dist`.

**GitHub Pages**: build, then publish `dist/` (for example with `actions/upload-pages-artifact` + `actions/deploy-pages`).

## How it's built

Vite + React + TypeScript, no backend. Dependencies: `react`, `react-dom`, `modern-screenshot` (DOM → PNG) and Inter, self-hosted from `@fontsource-variable/inter` in `src/fonts/`. "Inter Display" is the same variable font read at its display optical size, and the export waits for `document.fonts.ready` so the PNG always has the right fonts.

| File | What it does |
| --- | --- |
| `src/Board.tsx`, `src/board.css` | The board image. Colours are CSS variables in `:root` in `board.css`. |
| `src/App.tsx`, `src/PickupCard.tsx`, `src/app.css` | The entry form and live preview |
| `src/model.ts` | Data, sorting, warnings, sample data, WhatsApp text |
| `src/exporter.ts` | PNG render, share, download, clipboard |
| `src/storage.ts` | Autosave, history, remembered group names |
