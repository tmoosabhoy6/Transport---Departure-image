import { domToBlob } from 'modern-screenshot'
import type { Board } from './model'

export const fileName = (b: Board) => `departures-${b.date}.png`

/** Render the board node to a PNG at its native 1080px width. */
export async function renderPng(node: HTMLElement): Promise<Blob> {
  await document.fonts.ready
  // make sure every face the board uses is actually loaded, not just declared
  await Promise.all(
    ['400', '500', '600', '700', '800'].flatMap((w) => [
      document.fonts.load(`${w} 40px "Inter"`),
      document.fonts.load(`${w} 40px "Inter Display"`),
    ]),
  )
  const width = node.offsetWidth
  const height = node.offsetHeight
  const blob = await domToBlob(node, {
    width,
    height,
    scale: 1080 / width,
    type: 'image/png',
    backgroundColor: getComputedStyle(node).backgroundColor,
    // the preview scales the board with a transform on a parent; the clone must not inherit it
    style: { transform: 'none', margin: '0' },
  })
  if (!blob) throw new Error('Could not render the image')
  return blob
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** Web Share with the PNG when the device supports sharing files; otherwise download. */
export async function sharePng(
  blob: Blob,
  name: string,
  title: string,
): Promise<'shared' | 'downloaded' | 'cancelled' | 'needs-tap'> {
  const file = new File([blob], name, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      const n = (e as Error).name
      if (n === 'AbortError') return 'cancelled'
      // Safari drops the tap "gesture" while the image renders; a second tap shares instantly
      if (n === 'NotAllowedError') return 'needs-tap'
    }
  }
  downloadBlob(blob, name)
  return 'downloaded'
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}
