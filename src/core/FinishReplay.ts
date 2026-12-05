import { Quaternion } from 'three'
import type { RaceCar } from '../entities/RaceCar'

const HISTORY_SECONDS = 1.5
const SAMPLE_SECONDS = 1 / 30
const CAPACITY = 52
const STRIDE = 7

/** Fixed-size pose history; playback never advances the race, clocks or AI. */
export class FinishReplay {
  private readonly times = new Float64Array(CAPACITY)
  private readonly poses: Float32Array
  private readonly visible: Uint8Array
  private readonly toRotation = new Quaternion()
  private newest = -1
  private count = 0

  constructor(private readonly cars: RaceCar[]) {
    this.poses = new Float32Array(CAPACITY * cars.length * STRIDE)
    this.visible = new Uint8Array(CAPACITY * cars.length)
  }

  clear() { this.count = 0; this.newest = -1 }

  record(elapsedSeconds: number, force = false) {
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) return
    if (this.count && elapsedSeconds < this.times[this.newest]) this.clear()
    const delta = this.count ? elapsedSeconds - this.times[this.newest] : Infinity
    if (!force && delta + 1e-8 < SAMPLE_SECONDS) return
    if (delta > 1e-8 || !this.count) {
      this.newest = (this.newest + 1) % CAPACITY
      this.count = Math.min(CAPACITY, this.count + 1)
    }
    this.times[this.newest] = elapsedSeconds
    for (let i = 0; i < this.cars.length; i++) {
      const { root } = this.cars[i], cell = this.newest * this.cars.length + i
      root.position.toArray(this.poses, cell * STRIDE)
      root.quaternion.toArray(this.poses, cell * STRIDE + 3)
      this.visible[cell] = Number(root.visible)
    }
  }

  get duration() {
    if (!this.count) return 0
    const oldest = (this.newest - this.count + 1 + CAPACITY) % CAPACITY
    return Math.min(HISTORY_SECONDS, this.times[this.newest] - this.times[oldest])
  }

  play(progress01: number) {
    if (!this.count || !Number.isFinite(progress01)) return
    const end = this.times[this.newest]
    const target = end - this.duration * (1 - Math.max(0, Math.min(1, progress01)))
    let a = (this.newest - this.count + 1 + CAPACITY) % CAPACITY
    let b = a
    for (let j = 1; j < this.count; j++) {
      b = (a + 1) % CAPACITY
      if (this.times[b] >= target) break
      a = b
    }
    const span = this.times[b] - this.times[a]
    const fraction = span > 0 ? Math.max(0, Math.min(1, (target - this.times[a]) / span)) : 0
    const width = this.cars.length, pose = this.poses
    for (let i = 0; i < width; i++) {
      const root = this.cars[i].root, left = (a * width + i) * STRIDE, right = (b * width + i) * STRIDE
      const dx = pose[right] - pose[left], dy = pose[right + 1] - pose[left + 1], dz = pose[right + 2] - pose[left + 2]
      // A recovery teleport is a cut, never an apparent flight across the scenery.
      const distanceLimit = 2.8 + span * 115
      const t = fraction < 1 && dx * dx + dy * dy + dz * dz > distanceLimit * distanceLimit ? 0 : fraction
      root.position.set(pose[left] + dx * t, pose[left + 1] + dy * t, pose[left + 2] + dz * t)
      root.quaternion.fromArray(pose, left + 3).slerp(this.toRotation.fromArray(pose, right + 3), t)
      // On elimination the live game hides the player for its standings update.
      // Its final recorded pose still belongs in the finish camera replay.
      root.visible = i === 0 || !!this.visible[(fraction >= 1 ? b : a) * width + i]
    }
  }
}
