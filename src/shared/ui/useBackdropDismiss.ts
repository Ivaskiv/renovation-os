import { useRef } from 'react'
import type { MouseEvent, PointerEvent } from 'react'

// Native dialog backdrop events target the dialog itself, as can clicks on its padding.
function isBackdrop(event: MouseEvent<HTMLDialogElement> | PointerEvent<HTMLDialogElement>) {
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
  return event.target === event.currentTarget && (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
}

export function useBackdropDismiss(close: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onPointerDown: (event: PointerEvent<HTMLDialogElement>) => {
      start.current = event.isPrimary && event.button === 0 && isBackdrop(event) ? { x: event.clientX, y: event.clientY } : null
    },
    onPointerCancel: () => { start.current = null },
    onClick: (event: MouseEvent<HTMLDialogElement>) => {
      const origin = start.current
      start.current = null
      if (origin && event.detail > 0 && isBackdrop(event) && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 5) close()
    },
  }
}
