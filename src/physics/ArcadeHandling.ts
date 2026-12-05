import { clamp, damp } from './VehicleState'
import type { DriveInput, VehicleState } from './VehicleState'
import type { RoadSurface } from '../ai/RacingLine'

export function drivePlayer(
  car: VehicleState,
  input: DriveInput,
  curvature: number,
  road: RoadSurface,
  dt: number,
) {
  const oldSpeed = car.speed
  const speed = Math.abs(oldSpeed)
  const turn = Number(input.right) - Number(input.left)
  const throttle = input.throttle && car.stun <= 0
  car.steer = damp(car.steer, turn, turn ? 8 : 11, dt)
  const driftRequested =
    input.handbrake && oldSpeed > 14 && (Math.abs(car.steer) > 0.18 || car.drift > 0.22)
  car.drift = damp(car.drift, driftRequested ? 1 : 0, driftRequested ? 3.5 : 5.2, dt)
  const boostThreshold = car.boosting ? 0 : 5
  const manualBoost =
    input.nitro && !input.brake && oldSpeed > 1 && car.nitro > boostThreshold && car.stun <= 0
  const padBoost = car.trackBoost > 0 && car.stun <= 0
  car.boosting = manualBoost || padBoost || car.star > 0
  car.braking = input.brake || input.handbrake
  const traction = car.star > 0 ? 1 : road.grip * (car.slip > 0 ? 0.26 : 1) * (1 - 0.32 * car.offroad)
  const bankSupport = -Math.sign(curvature) * Math.sin(road.bank) * 9.81
  const lateralBudget = (25 + car.drift * 5 + (car.star > 0 ? 12 : 0)) * traction + bankSupport
  const excessLoad =
    car.airborne > 0 ? 0 : Math.max(0, speed * speed * Math.abs(curvature) - lateralBudget)

  // Rolling and aerodynamic drag also give a smooth transition out of a nitro run.
  const drag = 1.15 + speed * speed * 0.0024 + Math.abs(car.steer) * speed * 0.012
  let acceleration = 0
  if (input.brake) acceleration = oldSpeed > 0.12 ? -26 : -8.5
  else if (throttle) acceleration = oldSpeed < -0.12 ? 22 : Math.max(0, 15.8 - speed * 0.089)
  if (manualBoost || padBoost) acceleration += 17
  if (car.star > 0) acceleration += 25
  if (throttle && oldSpeed > 5) acceleration += car.slipstream * 3.6
  if (input.handbrake && speed > 1) acceleration -= Math.sign(oldSpeed) * (driftRequested ? 4 : 10)
  if (excessLoad > 0) acceleration -= Math.sign(oldSpeed) * Math.min(38, excessLoad * 0.58)
  if (speed > 0.05) acceleration -= Math.sign(oldSpeed) * drag

  let nextSpeed = oldSpeed + acceleration * dt
  if (!input.brake && !throttle && !car.boosting && oldSpeed * nextSpeed <= 0) nextSpeed = 0
  car.speed = clamp(nextSpeed, -12, car.star > 0 ? 88 : 78)
  car.acceleration = (car.speed - oldSpeed) / dt

  const wallInhibitsTurn = car.wallLock > 0 && Math.sign(car.offset) === Math.sign(car.steer)
  const steering = wallInhibitsTurn ? 0 : car.steer
  const steeringAuthority = Math.min(speed / 5, 1) * (1.75 - 0.76 * Math.min(speed / 68, 1))
  const direction = Math.sign(car.speed)
  const roadYawRate = curvature * car.speed
  // Shape the yaw separately from the velocity vector. Releasing the handbrake restores
  // rear grip progressively, allowing countersteer without snapping the body straight.
  let nose = -car.heading
  const centering = 2.25 - 0.87 * car.drift
  const yawRate =
    steering * steeringAuthority * direction * (1 + 0.5 * car.drift) -
    roadYawRate * 0.42 -
    nose * centering
  nose = clamp(nose + yawRate * dt, -0.99, 0.99)
  car.heading = -nose
  const grip = (7.4 - car.drift * 5.9) * traction * (car.airborne > 0 ? 0.2 : 1)
  const understeer = Math.sign(curvature) * Math.min(0.48, excessLoad * 0.008)
  const targetAngle = nose - steering * car.drift * 0.22 * direction - understeer
  car.velocityAngle = damp(car.velocityAngle, targetAngle, grip, dt)
  car.sideSpeed =
    Math.sin(car.velocityAngle) * car.speed - Math.sin(road.bank) * Math.min(speed / 20, 1) * 1.8
  car.offset += car.sideSpeed * dt
  const trackScale = clamp(1 - car.offset * curvature, 0.75, 1.25)
  car.distance += (car.speed * Math.cos(car.velocityAngle) * dt) / trackScale

  if (manualBoost) car.nitro = Math.max(0, car.nitro - 20 * dt)
  else {
    const slip = Math.max(Math.abs(nose - car.velocityAngle), Math.abs(steering) * 0.36)
    const reward = car.drift * Math.min(1, speed / 30) * Math.min(1, slip * 3.2)
    car.nitro = Math.min(100, car.nitro + reward * 19 * dt)
  }
}
