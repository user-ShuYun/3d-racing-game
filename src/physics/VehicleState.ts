export type Difficulty = 'easy' | 'normal' | 'hard' | 'master'

export interface DriveInput {
  throttle: boolean
  brake: boolean
  left: boolean
  right: boolean
  handbrake: boolean
  nitro: boolean
}

export interface VehicleState {
  id: number
  /** Unwrapped metres from the finish line. Negative values are on the starting grid. */
  distance: number
  /** Signed metres right of the racing line. */
  offset: number
  /** Three.js yaw relative to the track tangent. Positive values turn the nose left. */
  heading: number
  speed: number
  steer: number
  drift: number
  boosting: boolean
  braking: boolean
  acceleration: number
  nitro: number
  laps: number
  finished: boolean
  finishedAt: number
  nextGate: number
  /** Direction of travel relative to the track, in radians toward the driver's right. */
  velocityAngle: number
  sideSpeed: number
  impactCooldown: number
  wallLock: number
  stuckTime: number
  shield: number
  star: number
  stun: number
  slip: number
  spin: number
  spinDuration: number
  airborne: number
  jumpVelocity: number
  landing: number
  invulnerable: number
  slipstream: number
  offroad: number
  eliminated: boolean
  shortcut: boolean
  /** Optional lane requested by a game mode to dodge a hazard or collect a pickup. */
  aiLane: number | null
  aiTarget: number
  aiDecision: number
  aiTrafficLimit: number
  trackBoost: number
  onRamp: boolean
  onBoostPad: boolean
  boostPlan: number
  boostCooldown: number
}

export function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value))
}

export function damp(value: number, target: number, rate: number, dt: number) {
  return value + (target - value) * -Math.expm1(-rate * dt)
}

export function createVehicle(id: number, laneWidth: number): VehicleState {
  // A staggered standing start. The player's front bumper sits behind the front row.
  const grid = [
    [-8, -1],
    [-1.6, 1],
    [-2.9, -1],
    [-9.4, 1],
    [-16.6, -1],
    [-17.8, 1],
    [-24.5, -1],
  ]
  return {
    id,
    distance: grid[id][0],
    offset: grid[id][1] * laneWidth,
    heading: 0,
    speed: 0,
    steer: 0,
    drift: 0,
    boosting: false,
    braking: false,
    acceleration: 0,
    nitro: 64,
    laps: 0,
    finished: false,
    finishedAt: 0,
    nextGate: 0,
    velocityAngle: 0,
    sideSpeed: 0,
    impactCooldown: 0,
    wallLock: 0,
    stuckTime: 0,
    shield: 0,
    star: 0,
    stun: 0,
    slip: 0,
    spin: 0,
    spinDuration: 1.5,
    airborne: 0,
    jumpVelocity: 0,
    landing: 0,
    invulnerable: 0,
    slipstream: 0,
    offroad: 0,
    eliminated: false,
    shortcut: false,
    aiLane: null,
    aiTarget: grid[id][1] * laneWidth,
    aiDecision: id * 0.035,
    aiTrafficLimit: Infinity,
    trackBoost: 0,
    onRamp: false,
    onBoostPad: false,
    boostPlan: 0,
    boostCooldown: 0,
  }
}
