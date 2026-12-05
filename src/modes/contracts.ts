import type { Scene } from 'three'
import type { RaceSimulation, VehicleState } from '../physics/RaceSimulation'
import type { RaceCourse } from '../track/TrackPath'

export const MODES = [
  { id: 'classic', name: '经典竞速', english: 'Classic', hint: '三圈竞速 · 驾驶与氮气' },
  { id: 'items', name: '道具大乱斗', english: 'Item Race', hint: '三圈竞速 · 双槽战术道具' },
  { id: 'obstacles', name: '极限障碍赛', english: 'Obstacle Rush', hint: '三圈竞速 · 机关与空中特技' },
  {
    id: 'chaos',
    name: '混沌大逃杀',
    english: 'Chaos Elimination',
    hint: '道具和机关 · 每 25 秒淘汰末位',
  },
] as const
export type RaceMode = (typeof MODES)[number]['id']
export type ModeCue =
  | 'pickup'
  | 'roll'
  | 'missile'
  | 'warning'
  | 'shield'
  | 'mine'
  | 'oil'
  | 'emp'
  | 'star'
  | 'lightning'
  | 'explosion'
  | 'break'
  | 'jump'
  | 'ring'
  | 'block'
  | 'eliminate'
export type HitKind =
  | 'missile'
  | 'mine'
  | 'oil'
  | 'emp'
  | 'lightning'
  | 'ram'
  | 'barrier'
  | 'pendulum'
  | 'patch'
  | 'crate'
export interface Medals {
  hits: number
  blocks: number
  crates: number
  jumps: number
}
export interface ModeContext {
  scene: Scene
  track: RaceCourse
  sim: RaceSimulation
  emit: (text: string) => void
  sound: (cue: ModeCue) => void
  burst: (distance: number, offset: number, color: number, amount?: number, shortcut?: boolean) => void
  hit: (target: VehicleState, kind: HitKind, owner?: VehicleState, impulse?: number) => boolean
  stats: Medals
}
export function loopGap(from: number, to: number, length: number) {
  const delta = to - from
  return delta - Math.round(delta / length) * length
}
