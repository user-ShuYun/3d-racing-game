import type { VehicleState } from './VehicleState'

const MARK_SPACING = 8

/** Interpolate the leader's actual passage time at the following car's current progress. */
export class SplitTimes {
  private readonly times: Float64Array[]
  private readonly indices: Int32Array[]
  private readonly bins: number

  constructor(length: number, count: number) {
    this.bins = Math.ceil((length * 3) / MARK_SPACING) + 8
    this.times = Array.from({ length: count }, () => new Float64Array(this.bins))
    this.indices = Array.from({ length: count }, () => new Int32Array(this.bins))
    this.clear()
  }

  clear() {
    for (const record of this.indices) record.fill(-2147483648)
  }

  record(car: VehicleState, previous: number, start: number, dt: number) {
    if (car.distance <= previous) return
    const index = Math.floor(car.distance / MARK_SPACING)
    if (index === Math.floor(previous / MARK_SPACING)) return
    const slot = this.slot(index)
    if (this.indices[car.id][slot] === index) return
    this.times[car.id][slot] =
      start + (dt * (index * MARK_SPACING - previous)) / (car.distance - previous)
    this.indices[car.id][slot] = index
  }

  gap(leader: VehicleState, follower: VehicleState, now: number) {
    if (leader.finished && follower.finished) return Math.abs(leader.finishedAt - follower.finishedAt)
    const index = Math.floor(follower.distance / MARK_SPACING)
    const current = this.slot(index),
      next = this.slot(index + 1)
    const tags = this.indices[leader.id],
      times = this.times[leader.id]
    if (tags[current] === index) {
      const startDistance = index * MARK_SPACING
      const full = tags[next] === index + 1
      const span = full ? MARK_SPACING : leader.distance - startDistance
      const end = full ? times[next] : now
      if (span > 0) {
        const crossing =
          times[current] + ((end - times[current]) * (follower.distance - startDistance)) / span
        return Math.max(0, now - crossing)
      }
    }
    // Grid positions have no measured splits yet.
    return (
      Math.abs(leader.distance - follower.distance) /
      Math.max(10, (Math.abs(leader.speed) + Math.abs(follower.speed)) * 0.5)
    )
  }

  private slot(index: number) {
    return ((index % this.bins) + this.bins) % this.bins
  }
}
