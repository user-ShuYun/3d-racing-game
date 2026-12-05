import { clamp, damp } from '../physics/VehicleState'
import type { Difficulty, VehicleState } from '../physics/VehicleState'
import { DRIVERS } from './drivers'
import { LEVELS, RacingLine } from './RacingLine'
import type { RoadSurface } from './RacingLine'

function relativeGap(from: number, to: number, length: number) {
  const d = to - from
  return d - Math.round(d / length) * length
}

function chooseLane(
  car: VehicleState,
  field: VehicleState[],
  level: Difficulty,
  line: RacingLine,
  edge: number,
  takeShortcut: boolean,
) {
  const skill = LEVELS[level],
    driver = DRIVERS[car.id]
  const look = 3 + car.speed * (0.12 + skill.reaction * 0.16)
  let lane = line.lane(car.distance + look) * skill.line + driver.lane * edge
  if (takeShortcut) lane = Math.max(2.3, edge * 0.67)
  let leader: VehicleState | undefined, chaser: VehicleState | undefined
  let ahead = 12 + car.speed * (0.58 + driver.attack * 0.21),
    behind = -17
  for (const rival of field) {
    if (rival === car || rival.finished || rival.eliminated || rival.shortcut !== car.shortcut) continue
    const gap = relativeGap(car.distance, rival.distance, line.length)
    if (
      gap > 0 &&
      gap < ahead &&
      Math.min(Math.abs(rival.offset - lane), Math.abs(rival.offset - car.offset)) < 2.6
    ) {
      ahead = gap
      leader = rival
    }
    if (gap < -6 && gap > behind && rival.speed > car.speed + 0.5) {
      behind = gap
      chaser = rival
    }
  }
  car.aiTrafficLimit = Infinity
  if (leader && (car.speed > leader.speed - 2 || ahead < 13)) {
    const obstacle = leader
    const preferred =
      Math.abs(car.offset - obstacle.offset) > 0.6
        ? Math.sign(car.offset - obstacle.offset)
        : Math.abs(lane - obstacle.offset) > 0.4
          ? Math.sign(lane - obstacle.offset)
          : Math.sign(driver.lane)
    const pass = (side: number) => {
      const candidate = obstacle.offset + side * (2.8 + driver.attack * 0.32)
      if (Math.abs(candidate) > edge) return undefined
      for (const rival of field) {
        if (
          rival === car ||
          rival === obstacle ||
          rival.finished ||
          rival.eliminated ||
          rival.shortcut !== car.shortcut
        )
          continue
        const gap = relativeGap(car.distance, rival.distance, line.length)
        if (gap > -6 && gap < Math.min(ahead + 1, 12) && Math.abs(candidate - rival.offset) < 2.28)
          return undefined
      }
      return candidate
    }
    const passing = pass(preferred) ?? pass(-preferred)
    if (passing !== undefined) lane = passing
    if ((passing === undefined || Math.abs(car.offset - obstacle.offset) < 2.05) && ahead < 13) {
      car.aiTrafficLimit = Math.max(4, obstacle.speed + (ahead - 6) * 1.8)
    }
  } else if (chaser && Math.abs(line.curvature(car.distance)) < 0.013) {
    // Protect the inside while there is a full car length of clearance behind.
    const inside = Math.sign(line.curvature(car.distance + 33))
    lane += inside * (1 - driver.attack) * 2 + clamp(chaser.offset - lane, -1.1, 1.1) * 0.35
  }
  car.aiTarget = clamp(lane, -edge, edge)
  car.aiDecision = skill.reaction * (1.1 - driver.attack * 0.19)
}

export function driveOpponent(
  car: VehicleState,
  field: VehicleState[],
  difficulty: Difficulty,
  line: RacingLine,
  road: RoadSurface,
  takeShortcut: boolean,
  dt: number,
) {
  const skill = LEVELS[difficulty],
    driver = DRIVERS[car.id],
    player = field[0]
  const oldSpeed = car.speed,
    d = car.distance
  const edge = Math.max(0.25, road.halfWidth - 1.18)
  const bend = line.curvature(d + 2),
    nextBend = line.curvature(d + 15 + oldSpeed * 0.44)
  car.aiDecision -= dt
  if (car.aiDecision <= 0) chooseLane(car, field, difficulty, line, edge, takeShortcut)
  const lane = clamp(car.aiLane ?? car.aiTarget, -edge, edge)
  const pressure = player.eliminated ? 0 : clamp((player.distance - d) / 150, -0.45, 1)
  const targetProfile = line.speed(d + 6 - (driver.braking - 1) * 35)
  const catching = 1 + pressure * skill.catchUp
  let targetSpeed = targetProfile * driver.pace * catching
  const expert = difficulty === 'master'
  const drifting =
    oldSpeed > 18 &&
    Math.abs(bend) > 0.022 - driver.drifting * 0.011 &&
    (road.grip > 0.65 || expert) &&
    car.airborne <= 0
  car.drift = damp(car.drift, drifting ? 0.4 + 0.55 * driver.drifting : 0, 4, dt)
  if (drifting && car.spin <= 0)
    car.nitro = Math.min(100, car.nitro + car.drift * (11 + 5 * driver.drifting) * dt)
  const straight = Math.max(Math.abs(bend), Math.abs(nextBend)) < (expert ? 0.012 : 0.009)
  const opening = expert && line.speed(d + 22) > targetProfile + 2
  const cornerExit =
    Math.abs(nextBend) < (opening ? 0.022 : 0.009) && Math.abs(bend) < (opening ? 0.035 : 0.02)
  const boostWindow = straight || (cornerExit && driver.attack > 0.6)
  car.boostCooldown = Math.max(0, car.boostCooldown - dt)
  if (
    !car.boostPlan &&
    !car.boostCooldown &&
    boostWindow &&
    car.speed > 16 &&
    car.nitro > 24 + (1 - driver.attack) * 23 &&
    car.aiTrafficLimit > oldSpeed + 2
  ) {
    car.boostPlan = 1.15 + driver.attack * 0.85
    car.boostCooldown = 4.7 + (1 - driver.attack) * 2
  }
  car.boostPlan = Math.max(0, car.boostPlan - dt)
  const burn = car.boostPlan > 0 && car.nitro > 0 && car.stun <= 0 && (cornerExit || straight)
  if (burn) car.nitro = Math.max(0, car.nitro - 20 * dt)
  car.boosting = burn || car.star > 0 || (car.trackBoost > 0 && car.stun <= 0)
  targetSpeed += car.slipstream * 3 + (car.boosting ? 12 : 0) + (car.star > 0 ? 14 : 0)
  if (car.star <= 0) targetSpeed = Math.min(targetSpeed, car.aiTrafficLimit)
  if (car.stun > 0) targetSpeed = Math.max(0, oldSpeed - (1.15 + oldSpeed * oldSpeed * 0.0024) * dt)
  if (car.slip > 0 && car.star <= 0) targetSpeed *= 0.87
  const rate =
    targetSpeed > oldSpeed
      ? skill.launch * (1 - 0.31 * clamp(oldSpeed / skill.pace, 0, 1)) +
        (car.boosting ? 12 : 0) +
        car.slipstream * 3.6
      : skill.brake * driver.braking
  car.speed = clamp(
    oldSpeed + clamp(targetSpeed - oldSpeed, -rate * dt, rate * dt),
    0,
    car.star > 0 ? 88 : 78,
  )
  car.acceleration = (car.speed - oldSpeed) / dt
  car.braking = car.acceleration < -3
  const grip = car.star > 0 ? 1 : road.grip * (car.slip > 0 ? 0.23 : 1)
  const sideLimit = Math.min(6.9, 0.15 + car.speed * 0.32)
  // A sliding rear axle carries the car outward even while the nose points into
  // the corner. Lane feedback countersteers this real lateral displacement.
  const slide = Math.sign(bend) * car.drift * Math.min(2.9, car.speed * Math.abs(bend) * 2.8)
  const targetSide = clamp((lane - car.offset) * 1.65 - slide, -sideLimit, sideLimit)
  if (car.slip > 0) car.sideSpeed = Math.sin(car.velocityAngle) * car.speed
  car.sideSpeed = damp(
    car.sideSpeed,
    targetSide,
    (4.5 - car.drift * 1.2) * grip * (car.airborne > 0 ? 0.23 : 1),
    dt,
  )
  car.offset += car.sideSpeed * dt
  const motion = Math.atan2(car.sideSpeed, Math.max(3, car.speed))
  car.velocityAngle = motion
  car.heading = damp(car.heading, -motion - Math.sign(bend) * car.drift * 0.28, 5.8, dt)
  car.steer = damp(car.steer, clamp(bend * 20 + motion, -1, 1), 6.5, dt)
  car.distance += (car.speed * Math.cos(motion) * dt) / clamp(1 - car.offset * bend, 0.72, 1.3)
}
