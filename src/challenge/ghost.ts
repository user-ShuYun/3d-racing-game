import { Object3D, Quaternion, Scene, Vector3 } from 'three'
import type { RaceMode } from '../modes/contracts'
import { GhostCar } from './ghostCar'
import { loadLocalGhost, saveLocalGhost, type OfflineChallenge, type TrackId } from './ghostCode'
import {
  copyPose, interpolatePose, INTERVAL_MS, MAX_FRAMES, MAX_LAP_MS, packFrames, poseAt,
  unpackFrames, type GhostFrame, type GhostLap, type GhostPose,
} from './ghostFrames'

export { decodeChallenge, encodeChallenge, loadLocalGhost } from './ghostCode'
export type { ChallengeResult, OfflineChallenge, TrackId } from './ghostCode'
export type { GhostLap, GhostPose } from './ghostFrames'

function emptyPose(): GhostPose { return { position: new Vector3(), quaternion: new Quaternion() } }

function readWorld(pose: GhostPose, out: GhostPose) {
  if (pose instanceof Object3D) {
    pose.getWorldPosition(out.position)
    pose.getWorldQuaternion(out.quaternion)
  } else {
    out.position.copy(pose.position)
    out.quaternion.copy(pose.quaternion)
  }
}

export class GhostSession {
  bestThisRace: GhostLap | null = null
  private local: GhostLap | null
  private target: GhostLap | null
  private playback: GhostFrame[] = []
  private readonly model: GhostCar
  private readonly imported: boolean
  private frames: GhostFrame[] = []
  private readonly previous = emptyPose()
  private readonly current = emptyPose()
  private readonly boundary = emptyPose()
  private readonly scratch = emptyPose()
  private previousTime = 0
  private previousDistance = 0
  private lapStart = 0
  private laps = 0
  private lineTime: number | null = null
  private nextSample = INTERVAL_MS
  private cut = false
  private started = false
  private recording = true
  private show: boolean

  constructor(scene: Scene, private readonly track: TrackId, private readonly mode: RaceMode,
    rival?: OfflineChallenge | null, enabled = true) {
    this.show = enabled
    this.local = loadLocalGhost(track, mode)
    this.imported = !!rival && rival.result.track === track && rival.result.mode === mode
    this.target = this.imported ? rival!.ghost : this.local
    this.model = new GhostCar(scene, this.imported)
    if (this.target) this.playback = unpackFrames(this.target)
  }

  get targetLap() { return this.target }
  get enabled() { return this.show }
  set enabled(value: boolean) {
    this.show = value
    if (!value) this.model.root.visible = false
  }

  begin(pose: GhostPose, distance: number) {
    readWorld(pose, this.previous)
    this.started = true
    this.previousTime = this.lapStart = this.laps = 0
    this.previousDistance = distance
    this.lineTime = distance >= 0 ? 0 : null
    this.bestThisRace = null
    this.cut = false
    this.newLap(this.previous)
    this.model.root.visible = false
  }

  markReset() { this.cut = true }

  /** Clock belongs to the simulation. A paused/countdown frame cannot advance the tape. */
  update(elapsed: number, completedLaps: number, lastLapSeconds: number, distance: number, pose: GhostPose) {
    if (!this.started || !Number.isFinite(elapsed) || elapsed * 1000 <= this.previousTime) return
    const now = elapsed * 1000, old = this.previousTime
    readWorld(pose, this.current)
    const jump = this.cut || this.previous.position.distanceTo(this.current.position) > 4 + (now - old) * .14
    if (this.laps === 0 && this.lineTime === null && this.previousDistance < 0 && distance >= 0 && !jump) {
      this.lineTime = old + (now - old) * (-this.previousDistance / (distance - this.previousDistance))
    }
    if (completedLaps === this.laps + 1 && lastLapSeconds > 0) {
      const split = Math.min(now, Math.max(old, this.lapStart + lastLapSeconds * 1000))
      interpolatePose(this.previous, this.current, jump ? 0 : (split - old) / (now - old), this.boundary)
      this.section(old, split, this.previous, this.boundary, false)
      this.seal(Math.round(lastLapSeconds * 1000), this.boundary)
      this.laps = completedLaps
      this.lapStart = split
      this.newLap(this.boundary)
      this.section(split, now, this.boundary, this.current, jump)
    } else {
      this.section(old, now, this.previous, this.current, jump)
    }
    this.play(now)
    this.previous.position.copy(this.current.position)
    this.previous.quaternion.copy(this.current.quaternion)
    this.previousTime = now
    this.previousDistance = distance
    this.cut = false
  }

  private newLap(pose: GhostPose) {
    this.frames = [{ time: 0, cut: false, ...copyPose(pose) }]
    this.recording = true
    this.nextSample = INTERVAL_MS
  }

  private append(time: number, pose: GhostPose, cut: boolean) {
    const previous = this.frames[this.frames.length - 1]
    if (previous.time === time) {
      previous.position.copy(pose.position)
      previous.quaternion.copy(pose.quaternion)
      previous.cut ||= cut
    } else if (time > previous.time) {
      this.frames.push({ time, cut, ...copyPose(pose) })
    }
  }

  private section(from: number, to: number, a: GhostPose, b: GhostPose, cut: boolean) {
    if (!this.recording || to < from) return
    const end = to - this.lapStart
    if (end > MAX_LAP_MS || this.frames.length >= MAX_FRAMES - 2) {
      this.frames.length = 0
      this.recording = false
      return
    }
    if (cut) this.append(Math.max(0, Math.round(from - this.lapStart)), a, false)
    while (this.nextSample <= end + 1e-7) {
      const t = to === from ? 1 : (this.nextSample + this.lapStart - from) / (to - from)
      this.append(this.nextSample, interpolatePose(a, b, cut ? 0 : t, this.scratch), false)
      this.nextSample += INTERVAL_MS
    }
    if (cut) this.append(Math.round(end), b, true)
  }

  private seal(durationMs: number, endpoint: GhostPose) {
    if (!this.recording || durationMs < 1 || durationMs > MAX_LAP_MS ||
      (this.bestThisRace && durationMs >= this.bestThisRace.durationMs)) return
    this.append(durationMs, endpoint, false)
    let data: string
    try { data = packFrames(this.frames) } catch { return }
    const lap: GhostLap = Object.freeze({ track: this.track, mode: this.mode, durationMs, start: this.laps === 0 ? 'grid' : 'flying',
      lineMs: this.laps === 0 ? Math.min(durationMs, Math.round(this.lineTime ?? 0)) : 0, data })
    this.bestThisRace = lap
    if (!this.local || durationMs < this.local.durationMs) {
      this.local = lap
      saveLocalGhost(this.track, this.mode, lap)
      if (!this.imported) {
        this.target = lap
        this.playback = this.frames
      }
    }
  }

  private play(now: number) {
    const lap = this.target, root = this.model.root
    root.visible = false
    if (!this.show || !lap || !this.playback.length) return
    let clock = now - this.lapStart
    if (this.laps === 0 && lap.start === 'flying') {
      if (this.lineTime === null) return
      clock = now - this.lineTime
    } else if (this.laps > 0 && lap.start === 'grid') clock += lap.lineMs
    if (clock < 0 || clock > lap.durationMs) return
    poseAt(this.playback, clock, root)
    this.model.setDistanceToPlayer(root.position.distanceTo(this.current.position))
    root.visible = true
  }

  dispose() {
    this.started = false
    this.model.dispose()
    this.playback = []
    this.frames = []
  }
}
