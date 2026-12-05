import type { VehicleState } from '../physics/RaceSimulation'

/** Only the race clock is used, so a pause never advances the elimination deadline. */
export class Elimination {
  remaining = 25
  result: number | null = null
  private next = 25
  tick(elapsed: number, cars: VehicleState[]) {
    if (this.result !== null) return
    this.remaining = Math.max(0, this.next - elapsed)
    if (this.remaining > 1e-7) return
    const active = cars.filter((c) => !c.eliminated)
    const last = active.reduce((tail, c) =>
      c.distance < tail.distance || (c.distance === tail.distance && c.id > tail.id) ? c : tail,
    )
    last.eliminated = true
    last.boosting = false
    if (last.id === 0) this.result = active.length
    else if (active.length === 2) this.result = 1
    this.next += 25
    this.remaining = this.next - elapsed
    return { car: last, survivors: active.length - 1 }
  }
}
