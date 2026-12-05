import type { RaceCourse } from '../track/TrackPath'
import { driveOpponent } from '../ai/OpponentDriver'
import { DRIVERS } from '../ai/drivers'
import { RacingLine } from '../ai/RacingLine'
import { drivePlayer } from './ArcadeHandling'
import { SplitTimes } from './SplitTimes'
import { clamp, createVehicle, damp } from './VehicleState'
import type { Difficulty, DriveInput, VehicleState } from './VehicleState'

export type { Difficulty, DriveInput, VehicleState } from './VehicleState'
const GATES_PER_LAP = 24
const LAP_COUNT = 3
const CONTACT_WIDTH = 2.03
const CONTACT_LENGTH = 4.65

export class RaceSimulation {
  cars: VehicleState[] = []
  position = 1
  elapsed = 0
  lapTime = 0
  bestLap = 0
  lastLap = 0
  hit = 0
  aheadGap: number | null = null
  behindGap: number | null = null

  private readonly track: RaceCourse
  private readonly mainLine: RacingLine
  private readonly branchLine: RacingLine
  private readonly fork: number | null
  private readonly splits: SplitTimes
  private difficulty: Difficulty = 'normal'
  private elimination = false
  private lapStartedAt = 0
  private readonly previous = new Float64Array(DRIVERS.length)

  constructor(track: RaceCourse) {
    this.track = track
    this.mainLine = new RacingLine(track, false)
    this.branchLine = new RacingLine(track, true)
    let fork: number | null = null
    for (let d = 0; d < track.length; d += 2) {
      if (track.shortcutState(d, 3.6, false)) {
        fork = d
        break
      }
    }
    this.fork = fork
    this.splits = new SplitTimes(track.length, DRIVERS.length)
    this.reset('normal')
  }

  reset(difficulty: Difficulty, elimination = false) {
    this.difficulty = difficulty
    this.elimination = elimination
    this.splits.clear()
    this.mainLine.prepare(difficulty)
    this.branchLine.prepare(difficulty)
    this.elapsed = this.lapTime = this.lapStartedAt = this.bestLap = this.lastLap = this.hit = 0
    const lane = Math.min(2.4, this.track.halfWidth * 0.4)
    this.cars = DRIVERS.map((_, id) => createVehicle(id, lane))
    this.updatePosition()
  }

  resetPlayer(isSafe?: (distance: number, offset: number) => boolean) {
    const car = this.cars[0]
    if (car.finished || car.eliminated) return
    this.recover(car, isSafe)
    this.hit = 0
  }

  private recover(car: VehicleState, isSafe?: (distance: number, offset: number) => boolean) {
    for (let back = 0; back < this.track.length; back += 6) {
      const d = car.distance - back
      const road = this.track.roadAt(d, false)
      if (road.ramp) continue
      for (const fraction of [0, -0.47, 0.47, -0.76, 0.76]) {
        const offset = fraction * (road.halfWidth - 1.1)
        if (isSafe && !isSafe(d, offset)) continue
        const free = this.cars.every(
          (other) =>
            other === car ||
            other.eliminated ||
            other.finished ||
            other.shortcut ||
            Math.abs(this.shortGap(other.distance - d)) > 6 ||
            Math.abs(other.offset - offset) > 2.35,
        )
        if (!free) continue
        const { id, nitro, laps, nextGate } = car
        Object.assign(car, createVehicle(id, 1), {
          distance: d,
          offset,
          nitro,
          laps,
          nextGate,
          invulnerable: 1.5,
          aiTarget: offset,
        })
        return
      }
    }
  }

  launch(car: VehicleState, velocity: number) {
    if (car.finished || car.eliminated || car.jumpVelocity > 0 || car.airborne > 0.03 || velocity <= 0)
      return false
    car.jumpVelocity = clamp(velocity, 2, 11)
    car.airborne = 0.001
    return true
  }

  impactCar(car: VehicleState, duration: number, lateralImpulse = 0) {
    if (car.eliminated || car.finished || car.invulnerable > 0 || car.star > 0) return false
    if (car.shield > 0) {
      car.shield = 0
      return false
    }
    car.spinDuration = Math.max(0.15, duration)
    car.spin = car.spinDuration
    car.speed *= 0.48
    car.sideSpeed = clamp(car.sideSpeed + lateralImpulse, -7, 7)
    car.drift = 0
    car.boosting = false
    car.boostPlan = 0
    if (car.id === 0) this.hit = 1
    return true
  }

  step(dt: number, input: DriveInput) {
    if (this.cars[0].finished || !(dt > 0) || !Number.isFinite(dt)) return
    // Hosts ordinarily drive this with their own fixed accumulator. Substeps keep the
    // public entry point stable for occasional long animation frames as well.
    const frame = Math.min(dt, 0.05)
    const count = Math.ceil(frame * 60 - 1e-8)
    for (let i = 0; i < count && !this.cars[0].finished; i++) this.tick(frame / count, input)
  }

  private tick(dt: number, input: DriveInput) {
    const start = this.elapsed
    this.elapsed += dt
    this.hit *= Math.exp(-12 * dt)
    for (const car of this.cars) {
      this.previous[car.id] = car.distance
      if (car.eliminated) continue
      if (car.finished) {
        car.speed *= Math.exp(-0.45 * dt)
        car.distance += car.speed * dt
        continue
      }
      this.advanceClocks(car, dt)
      car.shortcut = this.track.shortcutState(car.distance, car.offset, car.shortcut)
      const road = this.track.roadAt(car.distance, car.shortcut)
      const line = car.shortcut ? this.branchLine : this.mainLine
      car.offroad =
        car.airborne > 0.1 ? 0 : clamp((Math.abs(car.offset) + 0.66 - road.halfWidth) / 1.15, 0, 1)
      if (road.ramp && !car.onRamp && car.speed > 12)
        this.launch(car, Math.min(8.8, 4.8 + car.speed * 0.063))
      if (road.boost && !car.onBoostPad && car.speed > 1) car.trackBoost = 1.15
      car.onRamp = road.ramp
      car.onBoostPad = road.boost
      this.updateDraft(car, dt)
      if (car.spin > 0) {
        car.speed *= Math.exp(-0.38 * dt)
        car.sideSpeed *= Math.exp(-1.4 * dt)
        car.distance += car.speed * dt
        car.offset += car.sideSpeed * dt
        car.acceleration = -Math.abs(car.speed) * 0.38
        car.braking = true
        car.boosting = false
      } else if (car.id === 0) {
        drivePlayer(car, input, line.curvature(car.distance), road, dt)
      } else {
        const forkAhead = this.fork === null ? Infinity : this.shortGap(this.fork - car.distance)
        const useBranch =
          car.id % 3 !== 0 &&
          (this.difficulty !== 'easy' || car.id === 2) &&
          forkAhead >= -3 &&
          forkAhead < 31
        driveOpponent(car, this.cars, this.difficulty, line, road, useBranch, dt)
      }
      const travel = car.distance - this.previous[car.id]
      car.distance = this.previous[car.id] + travel * road.progressScale
      if (car.offroad && car.star <= 0) {
        car.speed *= Math.exp(-(0.48 + Math.abs(car.speed) * 0.0025) * car.offroad * dt)
        if (car.id === 0 && Math.abs(car.speed) > 5)
          this.hit = Math.max(this.hit, car.offroad * (0.075 + 0.045 * Math.sin(this.elapsed * 44)))
      }
      if (car.id > 0) {
        car.stuckTime =
          Math.abs(travel) < 0.018 && car.stun <= 0 && car.spin <= 0 ? car.stuckTime + dt : 0
        if (car.stuckTime > 3.2) this.recover(car)
      }
      this.contain(car)
    }
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) this.resolveContact(this.cars[i], this.cars[j])
    }
    for (const car of this.cars) {
      if (car.eliminated) continue
      this.contain(car)
      if (!car.finished) this.splits.record(car, this.previous[car.id], start, dt)
      this.recordProgress(car, this.previous[car.id], start, dt)
    }
    const player = this.cars[0]
    if (player.finished) this.elapsed = player.finishedAt
    this.lapTime = player.finished ? this.lastLap : this.elapsed - this.lapStartedAt
    this.updatePosition()
  }

  private advanceClocks(car: VehicleState, dt: number) {
    car.impactCooldown = Math.max(0, car.impactCooldown - dt)
    car.wallLock = Math.max(0, car.wallLock - dt)
    car.invulnerable = Math.max(0, car.invulnerable - dt)
    car.shield = Math.max(0, car.shield - dt)
    car.star = Math.max(0, car.star - dt)
    car.stun = Math.max(0, car.stun - dt)
    car.slip = Math.max(0, car.slip - dt)
    car.spin = Math.max(0, car.spin - dt)
    car.trackBoost = Math.max(0, car.trackBoost - dt)
    car.landing = Math.max(0, car.landing - dt * 2.6)
    if (car.airborne > 0 || car.jumpVelocity > 0) {
      car.jumpVelocity -= 15.4 * dt
      car.airborne += car.jumpVelocity * dt
      if (car.airborne <= 0) {
        car.landing = clamp(-car.jumpVelocity / 10, 0.2, 1)
        car.airborne = car.jumpVelocity = 0
        if (car.id === 0) this.hit = Math.max(this.hit, car.landing * 0.48)
      }
    }
  }

  private updateDraft(car: VehicleState, dt: number) {
    let draft = 0
    if (car.speed > 12 && car.airborne < 0.3 && !car.spin) {
      for (const other of this.cars) {
        if (
          other === car ||
          other.eliminated ||
          other.finished ||
          other.shortcut !== car.shortcut ||
          other.speed < 12 ||
          Math.abs(other.airborne - car.airborne) > 0.9
        )
          continue
        const gap = this.shortGap(other.distance - car.distance),
          offset = Math.abs(other.offset - car.offset)
        if (gap < 3.4 || gap > 32 || offset > 2.8) continue
        draft = Math.max(draft, (1 - (gap - 3.4) / 32) * (1 - offset / 2.8))
      }
    }
    car.slipstream = damp(car.slipstream, draft, draft > car.slipstream ? 3.1 : 1.8, dt)
  }

  private contain(car: VehicleState) {
    // Project the rotating car footprint into the road's lateral axis before clamping.
    const radius = 1.03 * Math.abs(Math.cos(car.heading)) + 2.32 * Math.abs(Math.sin(car.heading))
    const limit = Math.max(0.1, this.track.roadAt(car.distance, car.shortcut).outerWidth - radius - 0.08)
    if (Math.abs(car.offset) <= limit) return
    const side = Math.sign(car.offset)
    car.offset = side * limit
    const impactSpeed = Math.max(0, side * car.sideSpeed)
    if (impactSpeed < 0.15) return
    if (!car.impactCooldown) {
      car.speed *= 1 - clamp(impactSpeed * 0.016, 0.06, 0.4)
      car.impactCooldown = 0.38
      if (car.id === 0) this.hit = Math.max(this.hit, clamp(0.15 + impactSpeed / 16, 0, 1))
    }
    car.sideSpeed = -side * Math.min(4, impactSpeed * 0.32)
    car.velocityAngle = Math.asin(clamp(car.sideSpeed / (car.speed || 1), -0.6, 0.6))
    car.heading = -car.velocityAngle
    car.wallLock = 0.23
  }

  private shortGap(distance: number) {
    return distance - Math.round(distance / this.track.length) * this.track.length
  }

  private resolveContact(a: VehicleState, b: VehicleState) {
    if (
      a.finished ||
      b.finished ||
      a.eliminated ||
      b.eliminated ||
      a.invulnerable > 0 ||
      b.invulnerable > 0 ||
      a.shortcut !== b.shortcut ||
      Math.abs(a.airborne - b.airborne) > 1.0
    )
      return
    const along = this.shortGap(b.distance - a.distance)
    const across = b.offset - a.offset
    if (Math.abs(along) >= CONTACT_LENGTH || Math.abs(across) >= CONTACT_WIDTH) return
    const x = across / CONTACT_WIDTH,
      z = along / CONTACT_LENGTH
    if (x * x + z * z >= 1) return
    // The item controller handles star rams and their single shield/medal event.
    if (a.star > 0 || b.star > 0) return

    const alongPush = CONTACT_LENGTH * Math.sqrt(1 - x * x) - Math.abs(along)
    const acrossPush = CONTACT_WIDTH * Math.sqrt(1 - z * z) - Math.abs(across)
    const longContact = Math.abs(z) > Math.abs(x) && Math.abs(z) > 0.5
    const impactAllowed = !a.impactCooldown && !b.impactCooldown
    let strength = 0
    if (longContact) {
      const sign = Math.sign(along) || 1
      const push = (alongPush + 0.015) * 0.5 * sign
      a.distance -= push
      b.distance += push
      const closing = Math.max(0, (a.speed - b.speed) * sign)
      if (closing > 0 && impactAllowed) {
        a.speed -= closing * 0.57 * sign
        b.speed += closing * 0.38 * sign
        strength = 0.18 + closing / 27
      }
    } else {
      const sign = Math.sign(across) || (a.id % 2 ? 1 : -1)
      const push = (acrossPush + 0.018) * 0.5 * sign
      a.offset -= push
      b.offset += push
      if (impactAllowed) {
        const closing = Math.max(0, (a.sideSpeed - b.sideSpeed) * sign)
        const impulse = Math.min(3, 0.5 + closing * 0.58) * sign
        a.sideSpeed -= impulse
        b.sideSpeed += impulse
        for (const car of [a, b]) {
          car.velocityAngle = Math.asin(clamp(car.sideSpeed / (car.speed || 1), -0.65, 0.65))
          car.speed *= 0.965
        }
        strength = 0.15 + closing / 12
      }
    }
    if (strength > 0) {
      a.impactCooldown = b.impactCooldown = 0.32
      if (a.id === 0 || b.id === 0) this.hit = Math.max(this.hit, Math.min(strength, 1))
    }
  }

  private recordProgress(car: VehicleState, previous: number, start: number, dt: number) {
    if (car.finished || car.distance <= previous) return
    const gate = (this.track.length * car.nextGate) / GATES_PER_LAP
    if (previous > gate || car.distance < gate) return
    const index = car.nextGate++
    if (!index || index % GATES_PER_LAP) return
    const crossing = start + dt * clamp((gate - previous) / (car.distance - previous), 0, 1)
    car.laps++
    if (car.id === 0) {
      this.lastLap = crossing - this.lapStartedAt
      this.bestLap = this.bestLap ? Math.min(this.bestLap, this.lastLap) : this.lastLap
      this.lapStartedAt = crossing
    }
    if (!this.elimination && car.laps >= LAP_COUNT) {
      car.finished = true
      car.finishedAt = crossing
      car.boosting = false
    }
  }

  private updatePosition() {
    const player = this.cars[0]
    this.position = 1
    let ahead: VehicleState | null = null,
      behind: VehicleState | null = null
    for (const other of this.cars) {
      if (other.id === 0 || other.eliminated) continue
      const inFront = other.finished
        ? !player.finished || other.finishedAt < player.finishedAt
        : !player.finished && other.distance > player.distance
      if (inFront) {
        this.position++
        if (!ahead || other.distance < ahead.distance) ahead = other
      } else if (!behind || other.distance > behind.distance) behind = other
    }
    this.aheadGap = ahead ? this.splits.gap(ahead, player, this.elapsed) : null
    this.behindGap = behind ? this.splits.gap(player, behind, this.elapsed) : null
  }
}
