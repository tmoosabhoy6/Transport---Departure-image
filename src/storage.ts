const PASTE = 'tb:paste'

export function loadPaste(): string {
  try {
    return localStorage.getItem(PASTE) ?? ''
  } catch {
    return ''
  }
}

export function savePaste(text: string) {
  try {
    localStorage.setItem(PASTE, text)
  } catch {
    /* storage blocked: the app still works for this visit */
  }
}
