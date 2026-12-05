import type { RaceMode, Medals } from '../modes/contracts'
import type { Difficulty } from '../physics/VehicleState'
import type { TrackDefinition } from '../track/tracks/types'
import { base64url, MAX_GHOST_BYTES, unbase64, unpackFrames, type GhostLap } from './ghostFrames'

export type TrackId = TrackDefinition['id']
export interface ChallengeResult {
  track: TrackId
  mode: RaceMode
  difficulty: Difficulty
  place: number
  totalMs: number
  bestMs: number
  laps: number
  name?: string
  color?: string
  stats?: Medals
}
export interface OfflineChallenge { readonly result: Readonly<ChallengeResult>; readonly ghost: GhostLap | null }

const MAX_HEADER = 1536
const MAX_PACKET = 2 + MAX_HEADER + MAX_GHOST_BYTES
const MAX_CODE = Math.ceil(MAX_PACKET * 4 / 3) + 16
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  return crc
})

export function checksum(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8)
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0')
}

function integer(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function resultFields(data: ChallengeResult): ChallengeResult {
  if (!data || !['coast','city','mountain','glacier'].includes(data.track) ||
      !['classic','items','obstacles','chaos'].includes(data.mode) ||
      !['easy','normal','hard','master'].includes(data.difficulty) ||
      !integer(data.place, 1, 7) || !integer(data.totalMs, 1, 7 * 86400000) ||
      !integer(data.bestMs, 0, data.totalMs) || !integer(data.laps, 0, 10000) ||
      (data.laps === 0) !== (data.bestMs === 0)) throw Error('挑战成绩字段无效。')
  const { track, mode, difficulty, place, totalMs, bestMs, laps } = data
  const result: ChallengeResult = { track, mode, difficulty, place, totalMs, bestMs, laps }
  if (data.name !== undefined) {
    if (typeof data.name !== 'string' || data.name.length > 48 || /[\u0000-\u001f]/.test(data.name)) throw Error('车手名称无效。')
    result.name = data.name
  }
  if (data.color !== undefined) {
    if (typeof data.color !== 'string' || !/^#[\da-f]{6}$/i.test(data.color)) throw Error('车身颜色无效。')
    result.color = data.color
  }
  if (data.stats !== undefined) {
    if (!data.stats || typeof data.stats !== 'object') throw Error('赛事统计无效。')
    const { hits, blocks, crates, jumps } = data.stats
    if (![hits, blocks, crates, jumps].every(n => integer(n, 0, 999999))) throw Error('赛事统计无效。')
    result.stats = Object.freeze({ hits, blocks, crates, jumps })
  }
  return Object.freeze(result)
}

export function encodeChallenge(result: ChallengeResult, ghost: GhostLap | null = null): string {
  const r = resultFields(result)
  if (ghost && (ghost.durationMs !== r.bestMs || ghost.mode !== r.mode || ghost.track !== r.track))
    throw Error('本次成绩与幽灵的赛道、模式或圈速不符。')
  if (ghost) unpackFrames(ghost)
  const header = encoder.encode(JSON.stringify({ r, g: ghost ? [ghost.durationMs, ghost.start, ghost.lineMs] : null }))
  const motion = ghost ? unbase64(ghost.data, MAX_GHOST_BYTES) : new Uint8Array()
  const bytes = new Uint8Array(2 + header.length + motion.length)
  bytes[0] = header.length >>> 8
  bytes[1] = header.length & 255
  bytes.set(header, 2)
  bytes.set(motion, 2 + header.length)
  return 'APEX1.' + base64url(bytes) + '.' + checksum(bytes)
}

export function decodeChallenge(input: string): OfflineChallenge {
  if (typeof input !== 'string' || input.length > MAX_CODE + 2048) throw Error('挑战码过长。')
  // URL-safe alphabet also permits the token to travel unchanged in a fragment or prose.
  const token = input.match(/APEX1\.([A-Za-z0-9_-]+)\.([0-9a-fA-F]{8})(?![0-9A-Za-z_-])/)
  if (!token || token[0].length > MAX_CODE) throw Error('没有找到完整的 APEX1 挑战码。')
  try {
    const bytes = unbase64(token[1], MAX_PACKET)
    if (checksum(bytes) !== token[2].toLowerCase()) throw Error('checksum')
    const size = bytes[0] * 256 + bytes[1]
    if (!size || size > MAX_HEADER || 2 + size > bytes.length) throw Error('size')
    const meta = JSON.parse(decoder.decode(bytes.subarray(2, 2 + size)))
    const result = resultFields(meta.r), motion = bytes.subarray(2 + size)
    let ghost: GhostLap | null = null
    if (meta.g !== null) {
      if (!Array.isArray(meta.g) || meta.g.length !== 3 || result.bestMs !== meta.g[0]) throw Error('ghost')
      ghost = Object.freeze({ track: result.track, mode: result.mode, durationMs: meta.g[0], start: meta.g[1],
        lineMs: meta.g[2], data: base64url(motion) })
      unpackFrames(ghost)
    } else if (motion.length) throw Error('trailing data')
    return Object.freeze({ result, ghost })
  } catch {
    throw Error('挑战码校验失败，请重新复制完整内容。')
  }
}

function storageKey(track: TrackId, mode: RaceMode) { return 'apexline.ghost.v1.' + track + '.' + mode }

export function loadLocalGhost(track: TrackId, mode: RaceMode): GhostLap | null {
  try {
    const saved = localStorage.getItem(storageKey(track, mode))
    if (!saved || saved.length > MAX_CODE + 512 || saved.length < 10) return null
    const json = saved.slice(9)
    if (saved.charAt(8) !== '.' || checksum(encoder.encode(json)) !== saved.slice(0, 8)) return null
    const parsed = JSON.parse(json)
    if (parsed.track !== undefined && parsed.track !== track || parsed.mode !== undefined && parsed.mode !== mode) return null
    const lap: GhostLap = { track, mode, durationMs: parsed.durationMs, start: parsed.start, lineMs: parsed.lineMs, data: parsed.data }
    unpackFrames(lap)
    return Object.freeze(lap)
  } catch { return null }
}

export function saveLocalGhost(track: TrackId, mode: RaceMode, lap: GhostLap) {
  try {
    const existing = loadLocalGhost(track, mode)
    if (existing && existing.durationMs <= lap.durationMs) return
    const json = JSON.stringify(lap)
    localStorage.setItem(storageKey(track, mode), checksum(encoder.encode(json)) + '.' + json)
  } catch { /* The in-memory lap remains available for replay and export without storage. */ }
}
