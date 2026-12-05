import { CubicBezierCurve3, MathUtils, Vector3 } from 'three'
import { makeCurve, type TrackDefinition } from './tracks'

export type TrackSample = { position: Vector3; tangent: Vector3; right: Vector3; normal: Vector3 }
/** Driving and gameplay plug-ins only depend on the sampled road, independently of its scenery. */
export type RaceCourse = Pick<TrackPath, 'length' | 'halfWidth' | 'sample' | 'roadAt' | 'shortcutState'>
export type Surface = {
  halfWidth: number
  outerWidth: number
  grip: number
  boost: boolean
  ramp: boolean
  bank: number
  progressScale: number
}
const up = new Vector3(0, 1, 0)
const smooth = (x: number) => MathUtils.smoothstep(x, 0, 1)

export class TrackPath {
  readonly length: number
  readonly halfWidth: number
  readonly mapPoints: Vector3[]
  readonly shortcutPoints: Vector3[] = []
  readonly fork?: { start: number; end: number; length: number; curve: CubicBezierCurve3 }
  private readonly points: Vector3[]
  private readonly directions: Vector3[]
  private readonly banks: Float32Array
  private readonly widths: Float32Array
  private readonly count = 1800

  constructor(readonly definition: TrackDefinition) {
    const curve = makeCurve(definition)
    this.length = curve.getLength()
    this.halfWidth = definition.width
    this.points = Array.from({ length: this.count }, (_, i) => {
      const p = curve.getPointAt(i / this.count)
      for (const lip of definition.ramps) {
        const d = (i / this.count - lip) * this.length
        if (d >= -16 && d <= 0) p.y += 2.7 * ((d + 16) / 16) ** 1.45
        if (d > 0 && d < 10) p.y += 2.7 * (1 - smooth(d / 10))
      }
      return p
    })
    const wrap = (i: number) => (i + this.count) % this.count
    this.directions = this.points.map((_, i) =>
      this.points[wrap(i + 1)]
        .clone()
        .sub(this.points[wrap(i - 1)])
        .normalize(),
    )
    const curvature = Float32Array.from(this.points, (_, i) => {
      const a = this.directions[wrap(i - 8)],
        b = this.directions[wrap(i + 8)]
      const angle = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)
      return (angle * this.count) / (16 * this.length)
    })
    // With driver-right positive, a banked right bend has a lower right shoulder.
    this.banks = curvature.map((turn) =>
      MathUtils.clamp(-turn * (definition.id === 'city' ? 1.7 : 3), -0.105, 0.105),
    )
    this.widths = Float32Array.from(this.points, (_, i) => {
      const nominal =
        this.halfWidth +
        (definition.id === 'coast' ? 0 : 0.43 * Math.sin((i / this.count) * Math.PI * 6) ** 2)
      const a = this.directions[wrap(i - 2)],
        b = this.directions[wrap(i + 2)]
      const bend = Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z))
      const usableRatio = definition.id === 'coast' ? 0.6 : definition.id === 'glacier' ? 0.63 : 0.66
      return MathUtils.clamp(
        (usableRatio * 4 * this.length) / (this.count * Math.max(0.001, bend)),
        4.4,
        nominal,
      )
    })
    // Limit each taper to ten centimetres per metre on both approaches to a hairpin.
    const widthStep = (0.1 * this.length) / this.count
    for (let i = 1; i < this.count; i++)
      this.widths[i] = Math.min(this.widths[i], this.widths[i - 1] + widthStep)
    for (let i = this.count - 2; i >= 0; i--)
      this.widths[i] = Math.min(this.widths[i], this.widths[i + 1] + widthStep)
    this.mapPoints = this.points.filter((_, i) => i % 9 === 0)
    if (definition.shortcut) {
      const { fromKnot, toKnot } = definition.shortcut
      const distances = curve.getLengths()
      const start = distances[fromKnot * 200],
        end = distances[toKnot * 200]
      const a = this.sample(start),
        b = this.sample(end)
      const connector = new CubicBezierCurve3(
        a.position,
        a.position.clone().addScaledVector(a.tangent, 43),
        b.position.clone().addScaledVector(b.tangent, -44),
        b.position,
      )
      connector.arcLengthDivisions = 600
      this.fork = { start, end, length: connector.getLength(), curve: connector }
      this.shortcutPoints = connector.getSpacedPoints(60)
    }
  }

  private along(distance: number) {
    return MathUtils.euclideanModulo(distance, this.length)
  }

  isBridge(distance: number) {
    const range = this.definition.bridge,
      t = this.along(distance) / this.length
    return !!range && t >= range[0] && t <= range[1]
  }

  shortcutState(distance: number, offset: number, alreadyOn: boolean) {
    if (!this.fork) return false
    const s = this.along(distance),
      { start, end } = this.fork
    return s >= start && s < end && (alreadyOn || (s < start + 5.5 && offset > 1.65))
  }

  roadAt(distance: number, shortcut = false): Surface {
    const s = this.along(distance),
      frac = s / this.length,
      def = this.definition
    const u = frac * this.count,
      i = Math.min(this.count - 1, Math.floor(u))
    let bank = MathUtils.lerp(this.banks[i], this.banks[(i + 1) % this.count], u - i)
    const bridge = def.bridge
    let width = MathUtils.lerp(this.widths[i], this.widths[(i + 1) % this.count], u - i)
    let runoff =
      def.id === 'coast' ? 1.35 : def.id === 'city' ? 0.75 : def.id === 'mountain' ? 0.83 : 1.05
    // Width blends on approach prevent cars from hitting an invisible step at a narrowing.
    if (bridge) {
      const edge = Math.min((frac - bridge[0]) * this.length, (bridge[1] - frac) * this.length)
      const weight = smooth((edge + 6) / 14)
      if (def.id === 'glacier') width = MathUtils.lerp(width, 3.7, weight)
      runoff = MathUtils.lerp(runoff, 0.19, weight)
    }
    if (def.id === 'coast')
      runoff = MathUtils.lerp(0.64, runoff, smooth((Math.min(s, this.length - s) - 44) / 11))
    let scale = 1
    if (shortcut && this.fork && s >= this.fork.start && s <= this.fork.end) {
      const { start, end, length } = this.fork
      const narrow = smooth(Math.min(s - start, end - s) / 31)
      width = MathUtils.lerp(width, 3.18, narrow)
      runoff = MathUtils.lerp(runoff, 0.18, narrow)
      bank *= 1 - narrow
      scale = (end - start) / length
    }
    const icy = def.ice.some(([a, b]) => frac >= a && frac <= b)
    return {
      halfWidth: width,
      outerWidth: width + runoff,
      bank,
      grip: icy ? 0.46 : def.id === 'city' ? 0.84 : 1,
      boost: def.boosts.some((t) => s >= t * this.length && s < t * this.length + 13),
      ramp: def.ramps.some((t) => s >= t * this.length - 2.2 && s < t * this.length + 0.2),
      progressScale: scale,
    }
  }

  sample(distance: number, offset = 0, shortcut = false): TrackSample {
    const s = this.along(distance),
      u = (s * this.count) / this.length
    const i = Math.min(this.count - 1, Math.floor(u)),
      next = (i + 1) % this.count
    let position: Vector3, tangent: Vector3
    if (shortcut && this.fork && s >= this.fork.start && s <= this.fork.end) {
      const t = (s - this.fork.start) / (this.fork.end - this.fork.start)
      position = this.fork.curve.getPointAt(t)
      tangent = this.fork.curve.getTangentAt(t)
    } else {
      position = this.points[i].clone().lerp(this.points[next], u - i)
      tangent = this.directions[i]
        .clone()
        .lerp(this.directions[next], u - i)
        .normalize()
    }
    const bank = this.roadAt(s, shortcut).bank
    const right = tangent.clone().cross(up).normalize().applyAxisAngle(tangent, -bank)
    const normal = right.clone().cross(tangent).normalize()
    return { position: position.addScaledVector(right, offset), tangent, right, normal }
  }
}
