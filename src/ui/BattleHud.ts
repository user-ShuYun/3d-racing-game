import { Vector3, type Camera } from 'three'
import { DRIVERS } from '../ai/drivers'
import type { RaceModes } from '../modes/RaceModes'
import { ITEM_KINDS, itemName, type ItemKind } from '../modes/items/itemTable'
import type { RaceSimulation, VehicleState } from '../physics/RaceSimulation'
import { element } from './Hud'

const icons: Record<ItemKind, [string, string]> = {
  missile: ['#ff8052', '<path d="m5 15 9-10 5-1-1 5-9 10-4-4Zm4-2 4 4m-8 0-2 4 4-2"/>'],
  shield: ['#6ceadf', '<path d="m12 2 8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z"/><path d="m8 11 3 3 5-6"/>'],
  mine: [
    '#ff596e',
    '<circle cx="12" cy="13" r="6"/><path d="M12 2v4m0 13v3M2 13h4m12 0h4M4 5l4 4m8 8 4 4m0-16-4 4M8 17l-4 4"/>',
  ],
  oil: ['#ba9ddf', '<path d="M12 2S5 10 5 14a7 7 0 1 0 14 0c0-4-7-12-7-12Z"/><path d="M9 15q1 3 4 3"/>'],
  emp: [
    '#83cfff',
    '<circle cx="12" cy="12" r="3"/><path d="M6 6a8 8 0 0 0 0 12m12-12a8 8 0 0 1 0 12M3 3a12 12 0 0 0 0 18M21 3a12 12 0 0 1 0 18"/>',
  ],
  star: ['#ffd773', '<path d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1z"/>'],
  lightning: ['#ad9dff', '<path d="m14 2-11 13h8l-2 7L22 9h-8z"/>'],
}
function feedbackLabel(car: VehicleState) {
  if (car.invulnerable > 0) return '复位保护'
  if (car.star > 0) return itemName.star
  if (car.shield > 0) return '护盾 ' + Math.ceil(car.shield) + 's'
  if (car.stun > 0) return '电磁干扰'
  if (car.airborne > 0.4) return '腾空'
  if (car.slip > 0) return '轮胎打滑'
  if (car.offroad) return '砂石缓冲区'
  if (car.shortcut) return '近道'
  if (car.trackBoost > 0) return '地面加速'
  return car.slipstream > 0.08 ? '≋ 尾流加速' : ''
}
export class BattleHud {
  private slots = Array.from(element('inventory').querySelectorAll<HTMLElement>('.item-slot'))
  private labels: HTMLElement[] = []
  private marker = new Vector3()
  private feedKey = ''
  constructor() {
    const parent = element('driver-labels')
    for (const d of DRIVERS.slice(1)) {
      const el = document.createElement('span')
      el.className = 'driver-name'
      el.textContent = d.name
      el.style.setProperty('--paint', d.color)
      el.hidden = true
      parent.append(el)
      this.labels.push(el)
    }
  }
  update(sim: RaceSimulation, modes: RaceModes, positions: Vector3[], camera: Camera) {
    const p = sim.cars[0]
    const clock = element('elimination-clock')
    clock.hidden = !modes.chaos
    if (modes.chaos) {
      clock.querySelector('b')!.textContent = modes.remaining.toFixed(1)
      clock.classList.toggle('urgent', modes.remaining <= 5)
    }
    element('rank-total').textContent = ' / ' + (modes.chaos ? modes.survivors : sim.cars.length)
    element('lap-total').textContent = modes.chaos ? '' : ' / 3'
    element('ahead-gap').textContent = sim.aheadGap === null ? '—' : '−' + sim.aheadGap.toFixed(1) + 's'
    element('behind-gap').textContent =
      sim.behindGap === null ? '—' : '+' + sim.behindGap.toFixed(1) + 's'
    const inv = element('inventory')
    inv.hidden = !modes.items
    if (modes.items)
      for (let i = 0; i < 2; i++) {
        const slot = modes.items.slots[i],
          el = this.slots[i]
        const rolling = Boolean(slot && slot.rolling > 0)
        const id = rolling
          ? ITEM_KINDS[Math.floor(sim.elapsed * 15 + i) % ITEM_KINDS.length]
          : slot?.kind
        const stamp = (id ?? 'empty') + rolling
        if (el.dataset.stamp === stamp) continue
        el.dataset.stamp = stamp
        el.classList.toggle('rolling', rolling)
        el.style.setProperty('--item', id ? icons[id][0] : '#a7a8ab')
        el.innerHTML =
          '<small>' +
          (i ? '备用' : '主槽 · E') +
          '</small>' +
          (id
            ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">' +
              icons[id][1] +
              '</svg><b>' +
              (rolling ? '抽取中' : itemName[id]) +
              '</b>'
            : '<b>空槽</b>')
      }
    element('missile-alert').hidden = !modes.items?.locked
    const feed = modes.feed.map((f) => f.text).join('\n')
    if (this.feedKey !== feed) {
      this.feedKey = feed
      element('event-feed').replaceChildren(
        ...modes.feed.map((f) => {
          const s = document.createElement('span')
          s.textContent = f.text
          return s
        }),
      )
    }
    const feedback = element('road-feedback')
    const status = feedbackLabel(p)
    feedback.hidden = !status
    feedback.textContent = status
    camera.updateMatrixWorld()
    this.labels.forEach((label, i) => {
      const car = sim.cars[i + 1],
        pos = positions[i + 1]
      this.marker.copy(pos)
      this.marker.y += 2.1
      this.marker.project(camera)
      label.hidden =
        car.eliminated ||
        pos.distanceToSquared(positions[0]) > 110 * 110 ||
        this.marker.z < -1 ||
        this.marker.z > 1 ||
        Math.abs(this.marker.x) > 1 ||
        Math.abs(this.marker.y) > 1
      if (!label.hidden) {
        label.style.left = 50 + 50 * this.marker.x + '%'
        label.style.top = 50 - 50 * this.marker.y + '%'
      }
    })
  }
}
