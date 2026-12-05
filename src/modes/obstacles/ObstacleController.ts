import { Object3D, MathUtils } from 'three'
import type { VehicleState } from '../../physics/RaceSimulation'
import { loopGap, type ModeContext } from '../contracts'
import { ObstacleArt } from './ObstacleArt'

type Kind = 'sweep' | 'pendulum' | 'crate' | 'patch' | 'ramp' | 'ring'
type Station = {
  id: number
  kind: Kind
  s: number
  side: number
  lane: number
  width: number
  depth: number
  span: number
  node: Object3D
  phase: number
  live: boolean
  last: number[]
}
const carRadius = 1.03
const layout: readonly [number, Kind][] = [
  [0.055, 'crate'],
  [0.125, 'sweep'],
  [0.21, 'pendulum'],
  [0.3, 'patch'],
  [0.36, 'patch'],
  [0.46, 'ramp'],
  [0.565, 'crate'],
  [0.64, 'sweep'],
  [0.705, 'pendulum'],
  [0.79, 'patch'],
  [0.88, 'ramp'],
]

export class ObstacleController {
  private readonly art: ObstacleArt
  private readonly stations: Station[] = []
  private elapsed = 0
  constructor(private ctx: ModeContext) {
    this.art = new ObstacleArt(ctx.scene)
    const length = ctx.track.length
    layout.forEach(([at, kind], i) => {
      const s = length * at,
        side = i % 2 === 0 ? 1 : -1
      this.add(kind, s, side)
      if (kind === 'ramp') {
        this.add('crate', s + 12, side)
        this.add('ring', s + 24, side)
      }
    })
    this.art.finish()
  }
  private add(kind: Kind, s: number, side: number) {
    const { track, sim } = this.ctx
    const half = track.roadAt(s).halfWidth
    // All solids stay on one side. Reserve an uninterrupted 3.4 m corridor even on narrow bridges.
    const usable = Math.min(half - 0.22, 2 * half - 3.45)
    const width = Math.min(
      kind === 'ramp' || kind === 'patch' ? 3.25 : kind === 'crate' ? 2.35 : 1.85,
      usable * 0.82,
    )
    const lane = side * (half - usable * 0.54),
      span = Math.max(0, (usable - width) * 0.41)
    const frame = this.art.frame(track.sample(s)),
      node = new Object3D()
    frame.add(node)
    node.position.x = -lane
    const station: Station = {
      id: this.stations.length,
      kind,
      s,
      side,
      lane,
      width,
      depth: kind === 'patch' ? 12 : kind === 'ramp' ? 6 : 2,
      span,
      node,
      phase: this.stations.length * 1.85,
      live: true,
      last: sim.cars.map(() => -Infinity),
    }
    this.stations.push(station)
    const part = this.art.part.bind(this.art)
    if (kind !== 'ring') {
      for (const z of [-13, -8]) part(frame, 'box', 'warning', -lane, 0.035, z, width, 0.042, 0.44)
    }
    if (kind === 'sweep') {
      part(node, 'box', 'warning', 0, 0.7, 0, width, 1.05, 0.67, true)
      part(node, 'box', 'red', 0, 1.27, 0, width + 0.12, 0.15, 0.76, true)
      part(frame, 'box', 'red', -lane, 0.055, 0, width + span * 2, 0.045, 0.26)
    } else if (kind === 'pendulum') {
      for (const sign of [-1, 1])
        part(frame, 'box', 'warning', sign * (track.roadAt(s).outerWidth + 0.52), 3.5, 0, 0.34, 7, 0.45)
      part(frame, 'box', 'steel', 0, 7, 0, (track.roadAt(s).outerWidth + 0.7) * 2, 0.36, 0.5)
      node.position.y = 6.8
      part(node, 'box', 'steel', 0, -2.65, 0, 0.13, 5.38, 0.13, true)
      part(node, 'ball', 'dark', 0, -5.8, 0, width, width, width, true)
      const belt = part(node, 'ring', 'red', 0, -5.8, 0, width * 0.51, width * 0.51, width * 0.51, true)
      belt.rotation.x = Math.PI / 2
      part(frame, 'box', 'red', -lane, 0.055, 0, width + span * 2, 0.04, 0.46)
    } else if (kind === 'crate') {
      part(node, 'box', 'wood', -0.36, 0.57, 0, 1.1, 1.13, 1, true)
      for (const z of [-0.52, 0.52])
        part(node, 'box', 'warning', -0.36, 0.59, z, 0.23, 1.33, 0.055, true).rotation.z = 0.7
      part(node, 'drum', 'orange', 0.72, 0.56, 0.12, 0.72, 1.12, 0.72, true)
      part(node, 'drum', 'white', 0.72, 0.66, 0.12, 0.75, 0.17, 0.75, true)
    } else if (kind === 'patch') {
      part(node, 'box', 'patch', 0, 0.042, 0, width, 0.06, 12)
      for (const sign of [-1, 1])
        part(node, 'box', 'red', sign * width * 0.48, 0.085, 0, 0.08, 0.045, 12)
      for (let i = -5; i < 6; i += 2.5)
        part(node, 'box', 'warning', 0, 0.084, i, width * 0.77, 0.042, 0.24)
    } else if (kind === 'ramp') {
      node.position.z = -3
      part(node, 'wedge', 'steel', 0, 0.04, 0, width, 1.1, 6)
      for (const sign of [-1, 1])
        part(node, 'box', 'cyan', sign * width * 0.46, 0.63, 0, 0.1, 0.08, 6.1).rotation.x = -0.18
      for (const z of [-1.5, 0, 1.5])
        part(node, 'box', 'warning', 0, 0.65 + z * 0.184, z, width * 0.72, 0.08, 0.24).rotation.x = -0.18
    } else {
      part(node, 'ring', 'cyan', 0, 3.55, 0, 1.95, 1.95, 1.95, true)
      part(node, 'ring', 'white', 0, 3.55, 0.14, 1.8, 1.8, 1.8, true)
    }
  }
  private offset(st: Station, time: number) {
    return (
      st.lane +
      (st.kind === 'sweep' || st.kind === 'pendulum'
        ? Math.sin(time * (st.kind === 'sweep' ? 1.65 : 2.1) + st.phase) * st.span
        : 0)
    )
  }
  private gap(car: VehicleState, st: Station) {
    return loopGap(car.distance, st.s, this.ctx.track.length)
  }
  /** The wedge rises from six metres before the takeoff line to its 1.1 m lip. */
  rampLift(car: VehicleState) {
    if (car.shortcut || car.airborne > 0.02) return 0
    for (const st of this.stations) {
      if (st.kind !== 'ramp' || Math.abs(car.offset - st.lane) > st.width * 0.5 + carRadius * 0.5)
        continue
      const ahead = this.gap(car, st)
      if (ahead >= 0 && ahead < 6) return 1.1 * (1 - ahead / 6)
    }
    return 0
  }
  isSafe(distance: number, offset: number) {
    return this.stations.every(
      (st) =>
        !st.live ||
        st.kind === 'ring' ||
        Math.abs(loopGap(distance, st.s, this.ctx.track.length)) > st.depth * 0.5 + 4 ||
        Math.abs(offset - st.lane) > st.span + st.width * 0.5 + 1.2,
    )
  }
  laneFor(car: VehicleState): number | null {
    if (car.shortcut || car.airborne > 0.4) return null
    let next: Station | undefined,
      best = Infinity
    for (const st of this.stations) {
      const gap = this.gap(car, st)
      if (
        !st.live ||
        st.kind === 'ring' ||
        gap < -st.depth * 0.5 - 2 ||
        gap > Math.max(22, car.speed * 1.7) ||
        gap >= best
      )
        continue
      next = st
      best = gap
    }
    if (!next) return null
    if (next.kind === 'ramp' && car.speed > 21 && (car.id + next.id) % 3 !== 0) return next.lane
    // Per-driver, per-lap errors are stable across frames.
    const roll = Math.abs(Math.sin(next.id * 27.4 + car.id * 56.8 + car.laps * 31.2) * 999) % 1
    if (roll < 0.075) return null
    const safe = -next.side * this.ctx.track.roadAt(next.s).halfWidth * 0.53
    return safe
  }
  step(dt: number) {
    this.elapsed += dt
    const { sim } = this.ctx
    for (const st of this.stations) {
      if (!st.live) continue
      const x = this.offset(st, this.elapsed)
      if (st.kind === 'sweep') st.node.position.x = -x
      if (st.kind === 'pendulum')
        st.node.rotation.z = Math.asin(MathUtils.clamp((st.lane - x) / 5.8, -1, 1))
      if (st.kind === 'ring') st.node.rotation.z = Math.sin(this.elapsed * 2) * 0.055
      for (const car of sim.cars) {
        if (!st.live || car.eliminated || car.finished || car.shortcut) continue
        const gap = this.gap(car, st),
          separation = Math.abs(car.offset - x)
        if (
          st.kind === 'pendulum' &&
          car.id === 0 &&
          gap < -2.1 &&
          gap > -4.6 &&
          separation > st.width * 0.5 + carRadius &&
          separation < st.width * 0.5 + carRadius + 1 &&
          this.elapsed - st.last[0] > 2
        ) {
          st.last[0] = this.elapsed
          this.ctx.emit('完美闪避摆锤！')
        }
        if (Math.abs(gap) > st.depth * 0.5 + 1.35 || separation > st.width * 0.5 + carRadius * 0.76)
          continue
        if (this.elapsed - st.last[car.id] < (st.kind === 'patch' ? 0.42 : 1.65)) continue
        if (st.kind === 'ring') {
          if (car.airborne < 0.85 || Math.abs(car.airborne + 0.6 - 3.55) > 2.05) continue
          st.last[car.id] = this.elapsed
          car.nitro = Math.min(100, car.nitro + 65)
          if (car.id === 0) {
            this.ctx.emit('空中特技 +65 NITRO')
            this.ctx.sound('ring')
          }
          this.ctx.burst(st.s, st.lane, 0x66ffdb, 14)
          continue
        }
        if (st.kind === 'ramp') {
          if (car.speed < 11 || gap > 0) continue
          const flightTime = Math.max(0.32, (24 + gap) / car.speed)
          const launchVelocity = 2.15 / flightTime + 7.7 * flightTime
          if (sim.launch(car, MathUtils.clamp(launchVelocity, 8.8, 11))) {
            car.airborne = 1.1
            st.last[car.id] = this.elapsed
          }
          continue
        }
        if (car.airborne > (st.kind === 'pendulum' ? 2.25 : st.kind === 'crate' ? 1.15 : 0.6)) continue
        st.last[car.id] = this.elapsed
        if (st.kind === 'crate') {
          st.live = false
          st.node.scale.setScalar(0)
          this.ctx.burst(st.s, st.lane, 0xffaf53, 27)
          if (car.id === 0) {
            this.ctx.stats.crates++
            this.ctx.sound('break')
            this.ctx.emit('撞碎路障！')
          }
          if (!car.boosting && car.trackBoost <= 0) this.ctx.hit(car, 'crate')
        } else if (st.kind === 'patch') this.ctx.hit(car, 'patch')
        else {
          const side = Math.sign(car.offset - x) || -st.side
          const landed = this.ctx.hit(
            car,
            st.kind === 'sweep' ? 'barrier' : 'pendulum',
            undefined,
            side * (st.kind === 'sweep' ? 3 : 8),
          )
          if (landed && car.id === 0) {
            this.ctx.emit(st.kind === 'sweep' ? '撞上横扫门' : '被摆锤击中')
            this.ctx.sound('explosion')
          }
        }
      }
    }
    this.art.update()
  }
  dispose() {
    this.art.dispose()
    this.stations.length = 0
  }
}
