import { Group, MathUtils } from 'three'
import { DRIVERS } from '../../ai/drivers'
import type { VehicleState } from '../../physics/VehicleState'
import { loopGap, type ModeContext } from '../contracts'
import { ItemVisuals, type PickupBox } from './ItemVisuals'
import { drawItem, itemName, type ItemKind, type ItemSlot } from './itemTable'

interface Inventory {
  slots: ItemSlot[]
  decision: number
  heldSince: number
  lastRow: number
}
interface Shot {
  actor: Group
  owner: VehicleState
  target: VehicleState | null
  distance: number
  offset: number
  speed: number
  life: number
  age: number
  shortcut: boolean
}
interface Trap {
  actor: Group
  owner: VehicleState
  kind: 'mine' | 'oil'
  distance: number
  offset: number
  shortcut: boolean
  life: number
  age: number
  contacts: Set<number>
}
const EMP_RANGE = 31
const valid = (car: VehicleState) => !car.finished && !car.eliminated
const driver = (car: VehicleState) => (car.id === 0 ? '你' : DRIVERS[car.id].name)

export class ItemController {
  private readonly boxes: PickupBox[] = []
  private readonly inventories = new Map<number, Inventory>()
  private readonly shots: Shot[] = []
  private readonly traps: Trap[] = []
  private readonly visuals: ItemVisuals
  private time = 0
  private warningClock = 0
  private disposed = false

  constructor(private readonly ctx: ModeContext) {
    const { track, sim } = ctx
    const rows = MathUtils.clamp(Math.round(track.length / 158), 4, 12)
    const spacing = track.length / rows
    for (let row = 0; row < rows; row++) {
      const ideal = Math.min(49, spacing * 0.31) + row * spacing
      // Score short search windows for visible approaches and natural corner exits.
      let best = ideal,
        bestScore = Infinity
      for (let step = -3; step <= 3; step++) {
        const s = ideal + step * spacing * 0.05
        const ahead = this.bend(s, 19),
          before = this.bend(s - 21, 15)
        let nearRamp = false
        for (let offset = -18; offset <= 18; offset += 2) {
          if (track.roadAt(s + offset).ramp) {
            nearRamp = true
            break
          }
        }
        const score =
          ahead * 0.91 - Math.min(before, 0.46) * 0.16 + Math.abs(step) * 0.012 + (nearRamp ? 3 : 0)
        if (score < bestScore) {
          bestScore = score
          best = s
        }
      }
      const width = track.roadAt(best).halfWidth
      const count = row % 2 === 0 ? 3 : 4
      const span = Math.min(width - 0.95, width * 0.63)
      for (let i = 0; i < count; i++) {
        const offset = MathUtils.lerp(-span, span, i / (count - 1))
        this.boxes.push({
          distance: best,
          offset,
          row,
          cooldown: 0,
          position: track.sample(best, offset).position,
        })
      }
    }
    for (const car of sim.cars)
      this.inventories.set(car.id, { slots: [], decision: 0.27 * car.id, heldSince: 0, lastRow: -1 })
    this.visuals = new ItemVisuals(ctx, this.boxes)
  }
  get slots(): ItemSlot[] {
    return this.inventories.get(0)?.slots ?? []
  }
  get locked() {
    return this.shots.some((s) => s.target?.id === 0 && valid(s.target) && valid(s.owner))
  }

  private bend(distance: number, span: number, shortcut = false) {
    const track = this.ctx.track
    return track
      .sample(distance - span, 0, shortcut)
      .tangent.angleTo(track.sample(distance + span, 0, shortcut).tangent)
  }
  private gap(from: number, to: number) {
    return loopGap(from, to, this.ctx.track.length)
  }
  private nearby(car: VehicleState) {
    const p = this.ctx.sim.cars[0]
    return (
      car.id === 0 || (p.shortcut === car.shortcut && Math.abs(this.gap(p.distance, car.distance)) < 65)
    )
  }
  private rank(car: VehicleState) {
    let position = 1,
      count = 0
    for (const other of this.ctx.sim.cars) {
      if (other.eliminated) continue
      count++
      if (other !== car && (other.finished || other.distance > car.distance)) position++
    }
    return { position, count }
  }
  private collect(car: VehicleState, inventory: Inventory) {
    if (car.shortcut || car.airborne > 1.8 || inventory.slots.length >= 2) return
    let best: PickupBox | undefined,
      lateral = 1.55
    for (const box of this.boxes) {
      if (
        box.cooldown > 0 ||
        box.row === inventory.lastRow ||
        Math.abs(this.gap(car.distance, box.distance)) > 2.55
      )
        continue
      const across = Math.abs(car.offset - box.offset)
      if (across <= lateral) {
        lateral = across
        best = box
      }
    }
    if (!best) return
    best.cooldown = 3
    inventory.lastRow = best.row
    const { position, count } = this.rank(car),
      kind = drawItem(position, count)
    if (!inventory.slots.length) inventory.heldSince = this.time
    inventory.slots.push({ kind, rolling: 0.8 })
    this.ctx.burst(best.distance, best.offset, 0x69fffa, 14)
    if (car.id === 0) this.ctx.sound('pickup')
  }
  private frontTarget(owner: VehicleState, distance = owner.distance) {
    let nearest: VehicleState | null = null,
      best = Math.min(270, this.ctx.track.length * 0.48)
    for (const car of this.ctx.sim.cars) {
      if (car === owner || !valid(car) || car.shortcut !== owner.shortcut) continue
      const gap = this.gap(distance, car.distance)
      if (gap > 0.4 && gap < best) {
        best = gap
        nearest = car
      }
    }
    return nearest
  }
  private missile(car: VehicleState) {
    const target = this.frontTarget(car),
      actor = this.visuals.take('missile')
    this.shots.push({
      actor,
      owner: car,
      target,
      distance: car.distance + 1.85,
      offset: car.offset,
      speed: Math.max(69, car.speed + 29),
      life: 6.5,
      age: 0,
      shortcut: car.shortcut,
    })
    this.visuals.place(actor, car.distance + 1.85, car.offset, car.shortcut, 0.86)
    if (target?.id === 0) {
      this.ctx.sound('warning')
      this.warningClock = 0.32
    }
    if (car.id === 0 && target) this.ctx.emit('已锁定 ' + driver(target))
  }
  private trap(car: VehicleState, kind: 'mine' | 'oil') {
    const actor = this.visuals.take(kind),
      distance = car.distance - (kind === 'oil' ? 4.8 : 3.25)
    this.traps.push({
      actor,
      kind,
      owner: car,
      distance,
      offset: car.offset,
      shortcut: car.shortcut,
      life: kind === 'mine' ? 19 : 13,
      age: 0,
      contacts: new Set(),
    })
    this.visuals.place(actor, distance, car.offset, car.shortcut)
  }
  private attack(
    target: VehicleState,
    kind: 'missile' | 'mine' | 'oil' | 'emp' | 'lightning',
    owner: VehicleState,
  ) {
    if (!this.ctx.hit(target, kind, owner)) return
    if (kind === 'missile' || kind === 'mine') {
      this.ctx.burst(target.distance, target.offset, 0xff9257, 24, target.shortcut)
      if (this.nearby(target)) this.ctx.sound('explosion')
    }
    if (target.id === 0) this.ctx.emit(driver(owner) + ' 的' + itemName[kind] + '命中你')
    else if (owner.id === 0) this.ctx.emit(itemName[kind] + '命中 ' + driver(target))
  }
  use(carId: number): void {
    if (this.disposed) return
    const car = this.ctx.sim.cars.find((c) => c.id === carId),
      inventory = this.inventories.get(carId)
    if (!car || !valid(car) || !inventory || car.stun > 0.05 || car.spin > 0.08) return
    const slot = inventory.slots[0]
    if (!slot || slot.rolling > 0) return
    const kind = slot.kind
    inventory.slots.shift()
    inventory.heldSince = this.time
    if (this.nearby(car)) this.ctx.sound(kind)
    if (car.id === 0) this.ctx.emit('已使用' + itemName[kind])
    switch (kind) {
      case 'shield':
        car.shield = 6
        break
      case 'star':
        car.star = 4.5
        break
      case 'missile':
        this.missile(car)
        break
      case 'mine':
      case 'oil':
        this.trap(car, kind)
        break
      case 'emp': {
        this.visuals.flash('emp', car, EMP_RANGE)
        const origin = this.ctx.track.sample(car.distance, car.offset, car.shortcut).position
        origin.y += car.airborne
        for (const target of this.ctx.sim.cars) {
          if (target === car || !valid(target)) continue
          const point = this.ctx.track.sample(target.distance, target.offset, target.shortcut).position
          point.y += target.airborne
          if (origin.distanceToSquared(point) <= EMP_RANGE ** 2) this.attack(target, kind, car)
        }
        break
      }
      case 'lightning': {
        // Unlike a road-bound missile, lightning can strike the leader across a split.
        // Sorting rivals also selects the closest challenger when the caster leads.
        const target = this.ctx.sim.cars
          .filter((c) => c !== car && valid(c))
          .sort((a, b) => b.distance - a.distance)[0]
        if (target) {
          this.visuals.flash('lightning', target, 1)
          this.attack(target, kind, car)
        }
        break
      }
    }
  }

  private missiles(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]
      if (!valid(s.owner)) {
        s.actor.visible = false
        this.shots.splice(i, 1)
        continue
      }
      s.age += dt
      s.life -= dt
      if (s.target && (!valid(s.target) || s.target.shortcut !== s.shortcut)) s.target = null
      if (!s.target && s.owner.shortcut === s.shortcut) s.target = this.frontTarget(s.owner, s.distance)
      const target = s.target
      const from = s.distance,
        priorOffset = s.offset
      if (target) {
        s.speed = Math.max(s.speed, target.speed + 29)
        s.offset = MathUtils.damp(s.offset, target.offset, 6.5, dt)
      }
      s.distance += s.speed * dt * this.ctx.track.roadAt(s.distance, s.shortcut).progressScale
      if (s.shortcut) s.shortcut = this.ctx.track.shortcutState(s.distance, s.offset, true)
      const height = 0.89 + Math.sin(Math.min(1, s.age / 0.82) * Math.PI) * 1.38
      this.visuals.place(s.actor, s.distance, s.offset, s.shortcut, height)
      s.actor.rotation.y -= Math.atan2(s.offset - priorOffset, Math.max(0.01, s.distance - from))
      s.actor.rotation.x -= 0.18 * Math.cos(Math.min(1, s.age / 0.82) * Math.PI)
      let impacted = false
      // A swept longitudinal interval also catches a close target between fixed timesteps.
      for (const car of this.ctx.sim.cars) {
        if (car === s.owner || !valid(car) || car.shortcut !== s.shortcut) continue
        const delta = this.gap(from, car.distance)
        if (
          delta < -2.25 ||
          delta > s.distance - from + 2.25 ||
          Math.abs(s.offset - car.offset) > 1.63 ||
          Math.abs(height - (car.airborne + 0.85)) > 2.1
        )
          continue
        this.attack(car, 'missile', s.owner)
        impacted = true
        break
      }
      if (impacted || s.life <= 0) {
        s.actor.visible = false
        this.shots.splice(i, 1)
      }
    }
  }
  private hazards(dt: number) {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i]
      t.life -= dt
      t.age += dt
      if (!valid(t.owner)) {
        t.actor.visible = false
        this.traps.splice(i, 1)
        continue
      }
      const mine = t.kind === 'mine'
      if (t.age > 0.19) {
        for (const car of this.ctx.sim.cars) {
          if (
            !valid(car) ||
            t.shortcut !== car.shortcut ||
            car.airborne > 0.74 ||
            t.contacts.has(car.id)
          )
            continue
          if (car === t.owner && t.age < 2.4) continue
          if (
            Math.abs(this.gap(t.distance, car.distance)) > (mine ? 2.45 : 3.65) ||
            Math.abs(car.offset - t.offset) > (mine ? 1.41 : 2.19)
          )
            continue
          this.attack(car, t.kind, t.owner)
          t.contacts.add(car.id)
          if (mine) {
            t.life = 0
            break
          }
        }
      }
      if (t.life <= 0) {
        t.actor.visible = false
        this.traps.splice(i, 1)
      }
    }
  }
  private think(car: VehicleState, inv: Inventory) {
    const slot = inv.slots[0]
    if (!slot || slot.rolling > 0) return
    const threat = this.shots.some((s) => s.target === car)
    const held = this.time - inv.heldSince
    const others = this.ctx.sim.cars.filter((c) => c !== car && valid(c) && c.shortcut === car.shortcut)
    const close = others.some((c) => Math.abs(this.gap(car.distance, c.distance)) < EMP_RANGE * 0.96)
    const chased = others.some((c) => {
      const d = this.gap(car.distance, c.distance)
      return d < -0.7 && d > -28 && Math.abs(c.offset - car.offset) < 3.4
    })
    let ready = false
    switch (slot.kind) {
      case 'shield':
        ready = car.shield <= 0 && (threat || chased || held > 5.8)
        break
      case 'missile':
        ready = !!this.frontTarget(car)
        break
      case 'oil':
      case 'mine':
        ready = chased || held > 7.5
        break
      case 'emp':
        ready = close
        break
      case 'star':
        ready =
          car.star <= 0 && (this.bend(car.distance + 10, 12, car.shortcut) < 0.26 || threat || held > 6)
        break
      case 'lightning':
        ready = others.length > 0
        break
    }
    if (ready) this.use(car.id)
  }

  isSafe(distance: number, offset: number, shortcut = false): boolean {
    return !this.traps.some(
      (t) =>
        t.shortcut === shortcut &&
        Math.abs(this.gap(distance, t.distance)) < 4.6 &&
        Math.abs(t.offset - offset) < (t.kind === 'oil' ? 2.55 : 1.78),
    )
  }
  laneFor(car: VehicleState): number | null {
    if (!valid(car)) return null
    const width = this.ctx.track.roadAt(car.distance, car.shortcut).halfWidth - 1.25
    const look = Math.max(15, car.speed * 0.87)
    let hazard: Trap | undefined,
      closest = look
    for (const t of this.traps) {
      const d = this.gap(car.distance, t.distance)
      if (
        t.shortcut !== car.shortcut ||
        t.contacts.has(car.id) ||
        d < -2 ||
        d >= closest ||
        Math.abs(t.offset - car.offset) > 2.8
      )
        continue
      closest = d
      hazard = t
    }
    if (hazard) {
      const shift = hazard.kind === 'oil' ? 3.05 : 2.38
      const choices = [hazard.offset - shift, hazard.offset + shift].filter(
        (x) => Math.abs(x) <= width && this.isSafe(hazard!.distance, x, car.shortcut),
      )
      choices.sort((a, b) => Math.abs(a - car.offset) - Math.abs(b - car.offset))
      return choices[0] ?? null
    }
    const inv = this.inventories.get(car.id)
    if (!inv || inv.slots.length >= 2 || car.shortcut) return null
    let lane: number | null = null,
      best = Infinity
    for (const box of this.boxes) {
      const d = this.gap(car.distance, box.distance)
      if (
        box.cooldown > 0 ||
        box.row === inv.lastRow ||
        d < -0.6 ||
        d > look + 12 ||
        !this.isSafe(box.distance, box.offset)
      )
        continue
      let score = Math.abs(box.offset - car.offset) + d * 0.036
      for (const other of this.ctx.sim.cars) {
        if (other === car || !valid(other) || other.shortcut) continue
        const gap = this.gap(car.distance, other.distance)
        if (gap > 0 && gap < d && Math.abs(other.offset - box.offset) < 1.6) score += 3
      }
      if (score < best) {
        best = score
        lane = box.offset
      }
    }
    return lane
  }

  step(dt: number): void {
    if (this.disposed || dt <= 0) return
    this.time += dt
    this.warningClock = Math.max(0, this.warningClock - dt)
    for (const b of this.boxes) b.cooldown = Math.max(0, b.cooldown - dt)
    for (const car of this.ctx.sim.cars) {
      const inv = this.inventories.get(car.id)
      if (!inv) continue
      if (!valid(car)) {
        inv.slots.length = 0
        continue
      }
      for (const slot of inv.slots) {
        if (slot.rolling <= 0) continue
        const click = Math.ceil(slot.rolling * 8)
        slot.rolling = Math.max(0, slot.rolling - dt)
        if (car.id === 0 && Math.ceil(slot.rolling * 8) < click) this.ctx.sound('roll')
        if (!slot.rolling && car.id === 0) this.ctx.emit('获得' + itemName[slot.kind])
      }
      if (
        inv.lastRow >= 0 &&
        !this.boxes.some(
          (b) => b.row === inv.lastRow && Math.abs(this.gap(car.distance, b.distance)) < 7,
        )
      )
        inv.lastRow = -1
      this.collect(car, inv)
      if (car.id !== 0 && (inv.decision -= dt) <= 0) {
        inv.decision = 0.32 + (car.id % 3) * 0.058
        this.think(car, inv)
      }
    }
    this.missiles(dt)
    this.hazards(dt)
    if (this.locked && this.warningClock <= 0) {
      this.ctx.sound('warning')
      this.warningClock = 0.32
    }
    for (const car of this.ctx.sim.cars)
      this.visuals.carStatus(
        car,
        this.shots.some((s) => s.target === car),
      )
    this.visuals.step(dt, this.time)
  }
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.visuals.dispose()
    this.inventories.clear()
    this.traps.length = this.shots.length = this.boxes.length = 0
  }
}
