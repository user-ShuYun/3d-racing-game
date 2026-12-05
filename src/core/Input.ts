import '../ui/touch.css'
import type { DriveInput } from '../physics/RaceSimulation'
import { readSaved, save } from '../ui/Hud'
import { isTouchDevice } from './device'

const navigationKeys = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

export class Input {
  private readonly down = new Set<string>()
  private readonly pointers = new Map<number, HTMLButtonElement>()
  private readonly held = new Set<string>()
  private readonly controls = document.querySelector<HTMLElement>('#touch-controls')!
  private readonly assist = this.controls.querySelector<HTMLButtonElement>('[data-auto-throttle]')!
  private readonly item = this.controls.querySelector<HTMLButtonElement>('[data-drive="item"]')!
  private touch = isTouchDevice()
  private racing = false
  private items = false
  private auto = readSaved('autoThrottle') !== 'false'

  constructor(action: (code: string) => void, active: () => boolean) {
    window.addEventListener('keydown', (event) => {
      if (active() && navigationKeys.has(event.code)) event.preventDefault()
      if (!event.repeat) action(event.code)
      this.down.add(event.code)
    })
    window.addEventListener('keyup', (event) => this.down.delete(event.code))
    window.addEventListener('blur', () => this.clear())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear()
    })

    // On some convertible devices the browser first advertises a fine pointer.
    window.addEventListener(
      'pointerdown',
      (event) => {
        if (!this.touch && event.pointerType === 'touch') {
          this.touch = true
          this.setRaceControls(this.racing, this.items)
        }
      },
      { capture: true, passive: true },
    )
    const capability = window.matchMedia?.('(any-pointer: coarse), (pointer: coarse)')
    capability?.addEventListener?.('change', () => {
      this.touch = isTouchDevice()
      this.setRaceControls(this.racing, this.items)
    })
    this.controls.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      event.stopPropagation()
    })
    this.controls.addEventListener('pointerdown', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-drive]')
      if (!button || button.hidden || !this.racing || !this.touch || event.button !== 0) return
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      this.pointers.set(event.pointerId, button)
      this.refreshHeld()
      if (button === this.item && this.items) action('KeyE')
    })
    this.controls.addEventListener('pointermove', (event) => {
      const previous = this.pointers.get(event.pointerId)?.dataset.drive
      if (previous !== 'left' && previous !== 'right') return
      const next = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLButtonElement>('button[data-drive]')
      const direction = next?.dataset.drive
      if (next && (direction === 'left' || direction === 'right') && direction !== previous) {
        this.pointers.set(event.pointerId, next)
        this.refreshHeld()
      }
    })
    const release = (event: PointerEvent) => {
      if (this.pointers.delete(event.pointerId)) this.refreshHeld()
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    this.controls.addEventListener('lostpointercapture', release)
    this.item.addEventListener('click', (event) => {
      if (event.detail === 0 && this.racing && this.items && this.touch) action('KeyE')
    })
    this.assist.addEventListener('click', () => {
      this.auto = !this.auto
      save('autoThrottle', String(this.auto))
      this.showAssist()
    })
    this.showAssist()
    this.setRaceControls(false, false)
  }

  private refreshHeld() {
    this.held.clear()
    for (const button of this.pointers.values()) this.held.add(button.dataset.drive!)
    for (const b of this.controls.querySelectorAll<HTMLButtonElement>('[data-drive]')) {
      b.toggleAttribute('data-held', this.held.has(b.dataset.drive!))
    }
  }

  private showAssist() {
    this.assist.setAttribute('aria-pressed', String(this.auto))
    this.assist.querySelector('b')!.textContent = this.auto ? '开' : '关'
  }

  setRaceControls(racing: boolean, items: boolean) {
    this.racing = racing
    this.items = items
    this.controls.hidden = !this.touch || !racing
    this.item.hidden = !items
    this.controls.toggleAttribute('data-items', items)
    document.getElementById('app')?.toggleAttribute('data-touch-device', this.touch)
    if (!racing) this.clear()
  }

  clear() {
    this.down.clear()
    this.pointers.clear()
    this.refreshHeld()
  }

  read(): DriveInput {
    const press = (touch: string, key: string, alternate: string) =>
      this.held.has(touch) || this.down.has(key) || this.down.has(alternate)
    const brake = press('brake', 'KeyS', 'ArrowDown')
    return {
      throttle: !brake && (press('throttle', 'KeyW', 'ArrowUp') || (this.racing && this.touch && this.auto)),
      brake,
      left: press('left', 'KeyA', 'ArrowLeft'),
      right: press('right', 'KeyD', 'ArrowRight'),
      nitro: press('nitro', 'ShiftLeft', 'ShiftRight'),
      handbrake: this.held.has('handbrake') || this.down.has('Space'),
    }
  }
}
