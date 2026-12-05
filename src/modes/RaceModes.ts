import type { Scene } from 'three'
import { DRIVERS } from '../ai/drivers'
import type { RaceSimulation, VehicleState } from '../physics/RaceSimulation'
import type { RaceCourse } from '../track/TrackPath'
import { BurstPool } from './BurstPool'
import { Elimination } from './Elimination'
import { ItemController } from './items/ItemController'
import { ObstacleController } from './obstacles/ObstacleController'
import {
  loopGap,
  type HitKind,
  type Medals,
  type ModeContext,
  type ModeCue,
  type RaceMode,
} from './contracts'

export class RaceModes {
  readonly stats: Medals = { hits: 0, blocks: 0, crates: 0, jumps: 0 }
  readonly items?: ItemController
  readonly obstacles?: ObstacleController
  readonly feed: { text: string; until: number }[] = []
  readonly chaos: boolean
  private readonly elimination?: Elimination
  get remaining() {
    return this.elimination?.remaining ?? 25
  }
  get result() {
    return this.elimination?.result ?? null
  }
  private bursts?: BurstPool
  private readonly ramLocks = new Map<number, number>()
  private readonly ctx: ModeContext
  private wasAirborne = false
  constructor(
    readonly id: RaceMode,
    scene: Scene,
    track: RaceCourse,
    private sim: RaceSimulation,
    sound: (cue: ModeCue) => void,
  ) {
    this.chaos = id === 'chaos'
    if (this.chaos) this.elimination = new Elimination()
    if (id !== 'classic') this.bursts = new BurstPool(scene)
    this.ctx = {
      scene,
      track,
      sim,
      stats: this.stats,
      sound,
      emit: (text) => this.report(text),
      burst: (s, o, c, n, branch) => this.bursts?.spawn(track.sample(s, o, branch).position, c, n),
      hit: (car, kind, owner, impulse) => this.hit(car, kind, owner, impulse),
    }
    if (id === 'items' || this.chaos) this.items = new ItemController(this.ctx)
    if (id === 'obstacles' || this.chaos) this.obstacles = new ObstacleController(this.ctx)
  }
  report(text: string) {
    if (this.feed[0]?.text === text && this.feed[0].until > this.sim.elapsed + 2.8) return
    this.feed.unshift({ text, until: this.sim.elapsed + 4.5 })
    this.feed.length = Math.min(3, this.feed.length)
  }
  get survivors() {
    return this.sim.cars.filter((c) => !c.eliminated).length
  }
  isSafe = (s: number, lane: number) =>
    (this.obstacles?.isSafe(s, lane) ?? true) && (this.items?.isSafe(s, lane) ?? true)
  beforeStep() {
    if (!this.items && !this.obstacles) return
    for (const car of this.sim.cars)
      if (car.id && !car.eliminated && !car.finished)
        car.aiLane = this.obstacles?.laneFor(car) ?? this.items?.laneFor(car) ?? null
  }
  afterStep(dt: number) {
    this.items?.step(dt)
    this.obstacles?.step(dt)
    const p = this.sim.cars[0]
    if (p.airborne > 0.015 && !this.wasAirborne && p.spin <= 0 && p.jumpVelocity > 0) {
      this.stats.jumps++
      this.ctx.sound('jump')
      this.report('飞跃起跳！')
    }
    this.wasAirborne = p.airborne > 0.015
    if (this.items) this.resolveAuras()
    this.bursts?.step(dt)
    while (this.feed.length && this.feed[this.feed.length - 1].until < this.sim.elapsed) this.feed.pop()
    const event = this.elimination?.tick(this.sim.elapsed, this.sim.cars)
    if (!event) return
    const last = event.car
    this.ctx.burst(last.distance, last.offset, 0xff6b31, 60, last.shortcut)
    this.ctx.sound('eliminate')
    this.report('[' + DRIVERS[last.id].name + '] 已被淘汰！剩余 ' + event.survivors + ' 辆')
  }
  finishFrame(dt: number) {
    this.bursts?.step(dt)
  }
  private resolveAuras() {
    for (const owner of this.sim.cars) {
      if (owner.eliminated || owner.finished || (!owner.star && !owner.shield)) continue
      for (const car of this.sim.cars) {
        if (
          car === owner ||
          car.eliminated ||
          car.finished ||
          car.shortcut !== owner.shortcut ||
          Math.abs(car.airborne - owner.airborne) > 1.6
        )
          continue
        if (
          Math.abs(loopGap(owner.distance, car.distance, this.ctx.track.length)) > 5.0 ||
          Math.abs(car.offset - owner.offset) > 2.5
        )
          continue
        const key = owner.id * 32 + car.id
        if ((this.ramLocks.get(key) ?? -1) > this.sim.elapsed) continue
        this.ramLocks.set(key, this.sim.elapsed + 1.25)
        const side = Math.sign(car.offset - owner.offset) || (car.id % 2 === 0 ? 1 : -1)
        if (owner.star > 0) {
          if (this.hit(car, 'ram', owner, side * 5.5)) {
            this.ctx.burst(car.distance, car.offset, 0xffce5d, 16, car.shortcut)
            if (!owner.id || !car.id)
              this.report(DRIVERS[owner.id].name + ' 用无敌冲刺撞飞了 ' + DRIVERS[car.id].name)
          }
        } else if (!car.star && !car.invulnerable) {
          car.sideSpeed = side * 4
          car.velocityAngle = Math.atan2(car.sideSpeed, Math.max(6, Math.abs(car.speed)))
          car.offset += side * 0.22
        }
      }
    }
  }
  private hit(car: VehicleState, kind: HitKind, owner?: VehicleState, impulse = 0) {
    if (car.eliminated || car.finished || car.star > 0 || car.invulnerable > 0) return false
    if (car.shield > 0) {
      car.shield = 0
      this.ctx.burst(car.distance, car.offset, 0x5aeafa, 18, car.shortcut)
      if (car.id === 0) {
        this.stats.blocks++
        this.ctx.sound('block')
        this.report('触发护盾格挡！')
      }
      return false
    }
    if (kind === 'oil') {
      car.slip = 1.8
      car.velocityAngle += (car.id % 2 ? 1 : -1) * 0.32
      car.speed *= 0.88
    } else if (kind === 'emp' || kind === 'lightning') {
      car.stun = kind === 'emp' ? 1.3 : 1.6
      car.speed *= 0.57
      car.boosting = false
    } else if (kind === 'patch') {
      car.speed *= 0.86
      car.slip = Math.max(car.slip, 0.56)
    } else if (kind === 'crate') {
      car.speed *= 0.88
      if (!car.id) this.sim.hit = Math.max(0.26, this.sim.hit)
    } else {
      this.sim.impactCar(car, kind === 'missile' ? 1.5 : kind === 'barrier' ? 0.65 : 1.05, impulse)
      if (kind === 'missile') car.speed = Math.sign(car.speed) * Math.min(2.2, Math.abs(car.speed))
      if (kind === 'missile' || kind === 'ram' || kind === 'pendulum')
        this.sim.launch(car, kind === 'ram' ? 5.8 : 4.2)
    }
    if (owner?.id === 0 && car.id !== 0) this.stats.hits++
    return true
  }
  dispose() {
    this.items?.dispose()
    this.obstacles?.dispose()
    this.bursts?.dispose()
    this.feed.length = 0
    this.ramLocks.clear()
  }
}
