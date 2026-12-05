import { Quaternion, Vector3 } from 'three'
import type { RaceMode } from '../modes/contracts'
import type { TrackDefinition } from '../track/tracks/types'

export interface GhostLap {
  readonly track: TrackDefinition['id']
  readonly mode: RaceMode
  readonly durationMs: number
  readonly start: 'grid' | 'flying'
  /** Time of the first timing-line crossing relative to GO for a standing-start lap. */
  readonly lineMs: number
  readonly data: string
}

export interface GhostPose { position: Vector3; quaternion: Quaternion }
export interface GhostFrame extends GhostPose { time: number; cut: boolean }

export const INTERVAL_MS = 100
export const MAX_LAP_MS = 20 * 60 * 1000
export const MAX_FRAMES = MAX_LAP_MS / INTERVAL_MS + 256
export const MAX_GHOST_BYTES = 138_000
const POSITION_SCALE = 25
const ORIENTATION_SCALE = 127 * Math.SQRT2

export function base64url(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096))
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function unbase64(text: string, limit: number): Uint8Array {
  if (!text || text.length > Math.ceil(limit * 4 / 3) || text.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(text))
    throw Error('挑战数据长度或编码有误。')
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

function writeUint(out: number[], value: number) {
  while (value >= 128) { out.push((value & 127) | 128); value >>>= 7 }
  out.push(value)
}

export function packFrames(frames: GhostFrame[]): string {
  const bytes: number[] = [], previous = [0, 0, 0]
  let priorTime = 0
  for (const frame of frames) {
    writeUint(bytes, frame.time - priorTime)
    priorTime = frame.time
    const xyz = [frame.position.x, frame.position.y, frame.position.z]
    for (let i = 0; i < 3; i++) {
      const q = Math.round(xyz[i] * POSITION_SCALE)
      if (!Number.isFinite(q) || Math.abs(q) > 250000) throw Error('幽灵坐标超出可记录范围。')
      const delta = q - previous[i]
      writeUint(bytes, delta < 0 ? -2 * delta - 1 : 2 * delta)
      previous[i] = q
    }
    // Store the three smaller quaternion components. The fourth follows from unit length.
    const quat = frame.quaternion.toArray()
    let largest = 0
    for (let i = 1; i < 4; i++) if (Math.abs(quat[i]) > Math.abs(quat[largest])) largest = i
    const sign = quat[largest] < 0 ? -1 : 1
    bytes.push(largest | (frame.cut ? 4 : 0))
    for (let i = 0; i < 4; i++) if (i !== largest)
      bytes.push(Math.max(-127, Math.min(127, Math.round(quat[i] * sign * ORIENTATION_SCALE))) + 127)
  }
  if (bytes.length > MAX_GHOST_BYTES) throw Error('本圈幽灵超出可分享的大小。')
  return base64url(Uint8Array.from(bytes))
}

export function unpackFrames(lap: GhostLap): GhostFrame[] {
  const { durationMs, lineMs, start } = lap
  if (!Number.isInteger(durationMs) || durationMs < 1 || durationMs > MAX_LAP_MS ||
      (start !== 'grid' && start !== 'flying') || !Number.isInteger(lineMs) || lineMs < 0 ||
      lineMs > durationMs || (start === 'flying' && lineMs !== 0) || typeof lap.data !== 'string')
    throw Error('幽灵圈速或发车信息有误。')
  const bytes = unbase64(lap.data, MAX_GHOST_BYTES), frames: GhostFrame[] = [], pos = [0, 0, 0]
  let cursor = 0, time = 0
  function read() {
    if (cursor >= bytes.length) throw Error('幽灵帧不完整。')
    return bytes[cursor++]
  }
  function uint() {
    let value = 0
    for (let shift = 0; shift < 21; shift += 7) {
      const b = read()
      value |= (b & 127) << shift
      if (!(b & 128)) return value
    }
    throw Error('幽灵帧超出编码范围。')
  }
  while (cursor < bytes.length) {
    const interval = uint()
    if ((!frames.length && interval !== 0) || (frames.length && (interval < 1 || interval > INTERVAL_MS)) ||
        frames.length >= MAX_FRAMES) throw Error('幽灵采样时间有误。')
    time += interval
    if (time > durationMs) throw Error('幽灵采样超出圈速。')
    for (let i = 0; i < 3; i++) {
      const zigzag = uint()
      pos[i] += (zigzag >>> 1) ^ -(zigzag & 1)
      if (Math.abs(pos[i]) > 250000) throw Error('幽灵坐标超出范围。')
    }
    const flags = read(), largest = flags & 3, q = [0, 0, 0, 0]
    if (flags > 7) throw Error('幽灵姿态标志有误。')
    let squared = 0
    for (let i = 0; i < 4; i++) if (i !== largest) {
      const b = read()
      if (b === 255) throw Error('幽灵姿态有误。')
      q[i] = (b - 127) / ORIENTATION_SCALE
      squared += q[i] * q[i]
    }
    if (squared > .77) throw Error('幽灵姿态超出范围。')
    q[largest] = Math.sqrt(1 - squared)
    frames.push({ time, cut: !!(flags & 4), position: new Vector3(pos[0], pos[1], pos[2]).divideScalar(POSITION_SCALE),
      quaternion: new Quaternion(q[0], q[1], q[2], q[3]) })
  }
  if (frames.length < 2 || time !== durationMs) throw Error('幽灵缺少完整的终点采样。')
  return frames
}

export function copyPose(pose: GhostPose): GhostPose {
  return { position: pose.position.clone(), quaternion: pose.quaternion.clone() }
}

export function interpolatePose(a: GhostPose, b: GhostPose, fraction: number, out: GhostPose) {
  const t = Math.max(0, Math.min(1, fraction))
  out.position.lerpVectors(a.position, b.position, t)
  out.quaternion.slerpQuaternions(a.quaternion, b.quaternion, t)
  return out
}

export function poseAt(frames: GhostFrame[], time: number, out: GhostPose) {
  let a = 0, b = frames.length - 1
  while (a + 1 < b) {
    const middle = (a + b) >>> 1
    if (frames[middle].time <= time) a = middle
    else b = middle
  }
  const left = frames[a], right = frames[b]
  const fraction = right.cut && time < right.time ? 0 : (time - left.time) / (right.time - left.time)
  return interpolatePose(left, right, fraction, out)
}
