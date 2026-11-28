# Design

## Board (the PNG)
Read on phones in WhatsApp, mostly at night. 1080px wide, height follows content. Deep night ground, cream text, gold for structure.

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#0d1626` | board ground, chip text |
| `--ink-2` | `#16223a` | day marker fill |
| `--cream` | `#f4ead5` | text, group chips |
| `--cream-2` | cream at 66% | icons, separators, footer |
| `--gold` | `#d9b45a` | date, AM/PM, rail dots, day markers, "Tonight" |
| `--gold-deep` | `#7a5a12` | pax numbers on cream chips |
| `--amber` | `#f5a83a` | "Faiz", notice emphasis |
| `--sky` | `#82c8f5` | Baghdad Airport |
| `--rose` | `#f490ad` | Najaf Airport |

Type: Inter Display 700 for the title (140px) and times (88px); Inter for everything else (date 58, notice 38, day 40, chips 34, info lines 36, footer 30). Icons are Lucide-style inline SVG, 2px stroke.

Layout: 72px side padding. Timeline rows are `52px rail | 232px time | content`. The rail is drawn per row so it stays continuous; gold dots sit on the first line of each time.

## Editor
Operate surface, mobile-first: one paste box, a read-back of what was understood (pickups, pax, rows left off with their Arabic note, warnings), and the live board. Light by default, matching dark theme under `prefers-color-scheme: dark`. On phones the board sits below and a bottom dock keeps Board / Text / Share in reach once a board exists.
