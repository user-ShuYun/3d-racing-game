import type { RaceCourse, Surface } from '../track/TrackPath'
import { clamp } from '../physics/VehicleState'
import type { Difficulty } from '../physics/VehicleState'

export type RoadSurface = Surface

export const LEVELS = {
  easy: { pace: 40, grip: 19, brake: 14, launch: 10, reaction: 0.36, line: 0.63, catchUp: 0.035 },
  normal: { pace: 51, grip: 24, brake: 18.5, launch: 12.2, reaction: 0.27, line: 0.79, catchUp: 0.047 },
  hard: { pace: 59, grip: 31, brake: 23, launch: 14.5, reaction: 0.18, line: 0.91, catchUp: 0.055 },
  master: { pace: 65, grip: 37, brake: 27, launch: 15.8, reaction: 0.12, line: 0.98, catchUp: 0.06 },
}

export class RacingLine {
  private readonly bends: Float32Array
  private readonly line: Float32Array
  private readonly lineBends: Float32Array
  private readonly speeds: Float32Array
  private readonly roads: RoadSurface[]
  private readonly spacing: number
  readonly length: number

  constructor(track: RaceCourse, shortcut: boolean) {
    this.length = track.length
    const bins = Math.max(128, Math.ceil(track.length / 2.5))
    this.spacing = track.length / bins
    this.bends = new Float32Array(bins)
    this.line = new Float32Array(bins)
    this.lineBends = new Float32Array(bins)
    this.speeds = new Float32Array(bins)
    this.roads = new Array(bins)
    for (let i = 0; i < bins; i++) {
      const d = i * this.spacing
      const surface = track.roadAt(d, shortcut)
      this.roads[i] = surface
      const a = track.sample(d - 2, 0, shortcut).tangent
      const ax = a.x,
        az = a.z
      const b = track.sample(d + 2, 0, shortcut).tangent
      this.bends[i] = (Math.atan2(ax * b.z - az * b.x, ax * b.x + az * b.z) * surface.progressScale) / 4
    }
    // Outside on entry, touch the inside at the apex, and unwind toward the exit.
    for (let i = 0; i < bins; i++) {
      const d = i * this.spacing
      const inner = Math.tanh(this.curvature(d + 3) * 55)
      const approach = Math.tanh(this.curvature(d + 34) * 52)
      const exit = Math.tanh(this.curvature(d - 27) * 52)
      const apex = inner * 1.73 - approach * 0.54 - exit * 0.44
      this.line[i] = clamp(apex, -0.82, 0.82) * Math.max(0, this.roads[i].halfWidth - 1.6)
    }
    // Fit a circle through three planned wheel-path positions. A wide entry into
    // an icy hairpin gives a larger usable radius than its painted centreline.
    for (let i = 0; i < bins; i++) {
      const d = i * this.spacing,
        span = 11 * this.roads[i].progressScale
      const a = track.sample(d - span, this.lane(d - span), shortcut).position
      const b = track.sample(d, this.line[i], shortcut).position
      const c = track.sample(d + span, this.lane(d + span), shortcut).position
      const ux = b.x - a.x,
        uz = b.z - a.z,
        vx = c.x - b.x,
        vz = c.z - b.z
      const lengths = Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(c.x - a.x, c.z - a.z)
      this.lineBends[i] = lengths > 0 ? (2 * (ux * vz - uz * vx)) / lengths : this.bends[i]
    }
  }

  prepare(difficulty: Difficulty) {
    const profile = LEVELS[difficulty]
    const n = this.bends.length
    for (let i = 0; i < n; i++) {
      const curve = this.bends[i]
      const surface = this.roads[i]
      // A trained driver can carry speed across short icy arcs by spending some
      // of the remaining road width on a controlled slide. Narrow bridges leave
      // no spare width, so the normal grip-limited braking profile still applies.
      const slideRoom =
        difficulty === 'master' && surface.grip < 0.65 ? Math.max(0, surface.halfWidth - 3.85) : 0
      const slideAllowance = Math.min(11, (2 * slideRoom) / (0.79 * 0.79))
      const lateral = Math.max(
        8,
        profile.grip * surface.grip + slideAllowance - Math.sign(curve) * Math.sin(surface.bank) * 9.81,
      )
      const centerBend = Math.abs(curve)
      const lineBend = clamp(Math.abs(this.lineBends[i]), centerBend * 0.55, centerBend * 1.25 + 0.004)
      const useLine =
        (difficulty === 'master' ? 0.89 : difficulty === 'hard' ? 0.57 : 0.19) * profile.line
      const bend = centerBend + (lineBend - centerBend) * useLine
      this.speeds[i] = Math.min(profile.pace, Math.sqrt(lateral / Math.max(0.001, bend)))
    }
    // Work backwards around the closed loop, including the seam. An AI knows the
    // speed from which it can still brake for every forthcoming corner.
    for (let j = 2 * n - 1; j >= 0; j--) {
      const i = j % n,
        next = this.speeds[(i + 1) % n]
      const ds = this.spacing / this.roads[i].progressScale
      this.speeds[i] = Math.min(this.speeds[i], Math.sqrt(next * next + 2 * profile.brake * ds))
    }
  }

  private at(samples: Float32Array, distance: number) {
    const index = distance / this.spacing
    const whole = Math.floor(index),
      n = samples.length
    const i = ((whole % n) + n) % n
    return samples[i] + (samples[(i + 1) % n] - samples[i]) * (index - whole)
  }

  curvature(distance: number) {
    return this.at(this.bends, distance)
  }
  lane(distance: number) {
    return this.at(this.line, distance)
  }
  speed(distance: number) {
    return this.at(this.speeds, distance)
  }
}
