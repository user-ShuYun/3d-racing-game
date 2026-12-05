/** Includes phones, tablets and computers with both a fine pointer and a touchscreen. */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false
  return (
    (navigator.maxTouchPoints ?? 0) > 0 ||
    !!window.matchMedia?.('(any-pointer: coarse), (pointer: coarse)').matches
  )
}
