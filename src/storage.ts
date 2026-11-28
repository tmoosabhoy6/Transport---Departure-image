import type { Board } from './model'

const CURRENT = 'tb:current'
const HISTORY = 'tb:history'
const NAMES = 'tb:groupNames'
const HISTORY_MAX = 14

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the app keeps working in memory */
  }
}

export const loadCurrent = () => read<Board | null>(CURRENT, null)
export const saveCurrent = (b: Board) => write(CURRENT, b)

export const loadHistory = () => read<Board[]>(HISTORY, [])

/** Upsert a board into history (by id), newest first, capped at 14. Empty boards are skipped. */
export function pushHistory(b: Board): Board[] {
  const list = loadHistory().filter((h) => h.id !== b.id)
  if (b.pickups.length > 0) list.unshift(b)
  const next = list.sort((x, y) => y.updatedAt - x.updatedAt).slice(0, HISTORY_MAX)
  write(HISTORY, next)
  return next
}

export function removeHistory(id: string): Board[] {
  const next = loadHistory().filter((h) => h.id !== id)
  write(HISTORY, next)
  return next
}

export const loadGroupNames = () => read<string[]>(NAMES, [])

/** remember group names, most recent first */
export function rememberGroupNames(names: string[]): string[] {
  const clean = names.map((n) => n.trim().toUpperCase()).filter((n) => n.length > 1)
  if (!clean.length) return loadGroupNames()
  const next = [...new Set([...clean, ...loadGroupNames()])].slice(0, 300)
  write(NAMES, next)
  return next
}
