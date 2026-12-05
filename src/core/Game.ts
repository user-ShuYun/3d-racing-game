import '../ui/style.css'
import '../ui/championship.css'
import '../ui/publicBeta.css'
import { DirectionalLight, Matrix4, PCFShadowMap, Scene, Vector3, WebGLRenderer } from 'three'
import { RaceAudio } from '../audio/RaceAudio'
import { DrivingEffects } from '../entities/DrivingEffects'
import { RaceCar, setCarEnvironment } from '../entities/RaceCar'
import { RaceSimulation } from '../physics/RaceSimulation'
import { CoastTrack } from '../track/CoastTrack'
import { Garage } from '../ui/Garage'
import { Hud, element, formatTime, readSaved, transmission } from '../ui/Hud'
import { BattleHud } from '../ui/BattleHud'
import { TRACKS, type TrackDefinition } from '../track/tracks'
import { DRIVERS } from '../ai/drivers'
import { RaceModes } from '../modes/RaceModes'
import { CameraRig } from './CameraRig'
import { Input } from './Input'
import { isTouchDevice } from './device'
import { GhostSession, type ChallengeResult } from '../challenge/ghost'
import { ChallengePanel } from '../challenge/ChallengePanel'
import { ShareResults } from '../challenge/ShareResults'
import { FinishReplay } from './FinishReplay'

type Mode = 'menu' | 'countdown' | 'racing' | 'paused' | 'cinematic' | 'finished'
const colors: string[] = DRIVERS.map((d) => d.color)
const step = 1 / 60

export class Game {
  private readonly scene: Scene
  private readonly renderer: WebGLRenderer
  private track: CoastTrack
  private sim: RaceSimulation
  private readonly cars: RaceCar[]
  private readonly positions: Vector3[]
  private fx: DrivingEffects[] = []
  private rules?: RaceModes
  private readonly battleHud = new BattleHud()
  private readonly roadBasis = new Matrix4()
  private readonly sideAxis = new Vector3()
  private readonly lightOffset = new Vector3()
  private showroomTime = 0
  private filmTime = 0
  private readonly replay: FinishReplay
  private readonly share = new ShareResults()
  private ghost?: GhostSession
  private readonly challenge: ChallengePanel
  private readonly rig = new CameraRig()
  private readonly audio = new RaceAudio()
  private readonly input: Input
  private hud: Hud
  private readonly garage: Garage
  private readonly stage = element('stage')
  private readonly countdown = element('countdown')
  private readonly toast = element('race-toast')
  private keyLight: DirectionalLight | undefined
  private mode: Mode = 'menu'
  private pausedFrom: 'countdown' | 'racing' = 'racing'
  private lastTick = 0
  private accumulator = 0
  private time = 0
  private lights = 3
  private countValue = 0
  private goTime = 0
  private toastTime = 0
  private lastHit = 0
  private snapCamera = true
  private lastRender = 0
  private hudClock = 0
  private pixelRatio = Math.min(window.devicePixelRatio || 1, isTouchDevice() ? 1.5 : 1.65)
  private slowFrames = 0

  static async create(progress: (percent: number, text: string) => Promise<void>) {
    const scene = new Scene()
    await progress(36, '正在铺设赛道与布置灯光…')
    const track = new CoastTrack(scene, TRACKS.find(t => t.id === readSaved('track')) ?? TRACKS[0])
    const cars: RaceCar[] = []
    for (const color of colors) {
      if (cars.length % 2 === 0) await progress(55 + cars.length * 4, '正在装配赛车 ' + (cars.length + 1) + ' / ' + colors.length)
      cars.push(new RaceCar(color))
    }
    await progress(88, '正在启动展厅镜头…')
    return new Game(scene, track, cars)
  }
  private constructor(scene: Scene, track: CoastTrack, cars: RaceCar[]) {
    this.scene = scene
    this.renderer = new WebGLRenderer({
      canvas: element<HTMLCanvasElement>('world'),
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.setPixelRatio(this.pixelRatio)
    this.track = track
    setCarEnvironment(track.definition.id)
    this.bindLight()
    this.sim = new RaceSimulation(this.track)
    this.cars = cars
    this.replay = new FinishReplay(cars)
    for (const car of this.cars) this.scene.add(car.root)
    this.positions = this.cars.map((c) => c.root.position)
    this.hud = new Hud(this.track.mapPoints, this.track.shortcutPoints)
    this.garage = new Garage({
      color: (value) => this.cars[0].setColor(value),
      model: (value) => this.cars[0].setModel(value),
      eventChanged: () => this.challenge?.refresh(),
      poster: () => void this.share.poster(),
      copy: () => void this.share.copy(),
      sound: (muted) => {
        this.audio.unlock()
        this.audio.setMuted(muted)
      },
      start: () => this.start(),
      menu: () => this.menu(),
      resume: () => this.resume(),
      pause: () => this.pause(),
      camera: () => this.switchCamera(),
      track: (def) => this.changeTrack(def),
      item: () => this.useItem(),
    })
    this.audio.setMuted(this.garage.muted)
    this.challenge = new ChallengePanel(
      () => ({track: this.garage.course.id, mode: this.garage.mode}),
      result => this.garage.setEvent(result),
    )
    this.input = new Input(
      (code) => {
        if (code === 'KeyP' || code === 'Escape') {
          if (this.mode === 'cinematic') this.showResult()
          else if (this.mode === 'paused') this.resume()
          else this.pause()
        }
        if (code === 'KeyC') this.switchCamera()
        if (code === 'KeyE' || code === 'KeyF') this.useItem()
        if (code === 'KeyR' && this.mode === 'racing') {
          this.sim.resetPlayer(this.rules?.isSafe)
          this.ghost?.markReset()
          this.replay.clear()
          this.snapCamera = true
          this.fx[0]?.reset()
          this.notify('已安全复位 · 1.5 秒保护')
        }
      },
      () => this.mode === 'racing' || this.mode === 'countdown',
    )
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause()
      this.lastTick = 0
    })
    window.addEventListener('blur', () => this.pause())
    this.stage.addEventListener('contextmenu', (event) => {
      if (this.mode === 'racing' && this.rules?.items) {
        event.preventDefault()
        this.useItem()
      }
    })
    new ResizeObserver(() => this.resize()).observe(this.stage)
    element('track-length').textContent = (this.track.length / 1000).toFixed(2)
    this.menu()
    element('skip-film').onclick = () => this.showResult()
    window.addEventListener('hashchange', () => {
      if (this.mode === 'menu') this.challenge.openLink()
    })
    this.resize()
    // One animation loop and input handler set serve the entire game lifetime.
    this.renderer.setAnimationLoop(this.frame)
  }
  private bindLight() {
    this.keyLight = this.scene.children.find(
      (o): o is DirectionalLight => o instanceof DirectionalLight && o.castShadow,
    )
    if (this.keyLight) this.lightOffset.copy(this.keyLight.position).sub(this.keyLight.target.position)
  }
  private useItem() {
    if (this.mode === 'racing') this.rules?.items?.use(0)
  }
  private clearRace() {
    this.ghost?.dispose()
    this.ghost = undefined
    this.replay.clear()
    this.share.clear()
    this.rules?.dispose()
    this.rules = undefined
    this.fx.forEach((f) => f.dispose())
    this.fx = []
    this.audio.clearCues()
  }
  private changeTrack(def: TrackDefinition) {
    if (this.mode !== 'menu' || def.id === this.track.definition.id) return
    this.clearRace()
    this.track.dispose()
    this.track = new CoastTrack(this.scene, def)
    setCarEnvironment(def.id)
    this.sim = new RaceSimulation(this.track)
    this.bindLight()
    this.hud = new Hud(this.track.mapPoints, this.track.shortcutPoints)
    element('track-length').textContent = (this.track.length / 1000).toFixed(2)
    this.menu()
  }
  private setMode(mode: Mode) {
    this.mode = mode
    element('app').dataset.mode = mode
    element('race-hud').hidden = mode === 'menu' || mode === 'cinematic' || mode === 'finished'
    element('finish-film').hidden = mode !== 'cinematic'
    element('overlay').hidden = true
    this.input.setRaceControls(mode === 'racing', !!this.rules?.items)
    if (mode !== 'countdown') this.countdown.hidden = true
    if (mode !== 'racing') this.toast.hidden = true
    this.accumulator = 0
    this.lastTick = 0
  }
  private menu() {
    this.audio.idle()
    this.input.clear()
    this.clearRace()
    this.setMode('menu')
    this.showroomTime = 0
    this.challenge.refresh()
    this.cars.forEach((car, i) => {
      car.root.visible = i === 0
      car.update(1, 0, 0, false, false, 0, 0)
    })
    const hero = this.cars[0],
      base = this.track.sample(-10, 0)
    hero.root.position.copy(base.position)
    hero.root.rotation.set(0, Math.atan2(base.tangent.x, base.tangent.z), 0)
    this.centerLight(hero.root.position)
    this.resize()
    element('start').blur()
    this.challenge.openLink()
  }
  private start() {
    this.audio.unlock()
    this.audio.setMuted(this.garage.muted)
    this.audio.idle()
    this.input.clear()
    this.clearRace()
    this.sim.reset(this.garage.difficulty, this.garage.mode === 'chaos')
    this.rules = new RaceModes(this.garage.mode, this.scene, this.track, this.sim, (cue) =>
      this.audio.modeCue(cue),
    )
    this.fx = this.cars.map(() => new DrivingEffects(this.scene))
    this.ghost = new GhostSession(this.scene, this.track.definition.id, this.garage.mode,
      this.challenge.opponent, this.challenge.enabled)
    this.hud.setRecord(this.track.definition.id, this.garage.mode)
    this.rig.mode = 0
    this.snapCamera = true
    this.goTime = this.toastTime = this.lastHit = 0
    this.lights = 3
    this.countValue = 3
    this.setMode('countdown')
    this.countdown.textContent = '3'
    this.countdown.hidden = false
    this.audio.beep('count')
    this.cars.forEach((c) => {
      c.root.visible = true
      c.update(1, 0, 0, false, false, 0, 0)
    })
    this.syncCars(0)
    this.ghost.begin(this.cars[0].root, this.sim.cars[0].distance)
    this.replay.record(0, true)
    this.resize()
    this.drawRace(0, false)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  private pause() {
    if (this.mode !== 'racing' && this.mode !== 'countdown') return
    this.pausedFrom = this.mode
    this.audio.idle()
    this.audio.clearCues()
    this.input.clear()
    this.setMode('paused')
    this.garage.showDialog('paused')
  }
  private resume() {
    if (this.mode !== 'paused') return
    this.audio.unlock()
    this.input.clear()
    this.setMode(this.pausedFrom)
    this.countdown.hidden = this.pausedFrom !== 'countdown' && this.goTime <= 0
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  private finish() {
    this.audio.idle()
    this.audio.beep('finish')
    this.input.clear()
    const rules = this.rules!
    const result: ChallengeResult = {
      track: this.track.definition.id, mode: rules.id, difficulty: this.garage.difficulty,
      place: rules.result ?? this.sim.position, totalMs: Math.round(this.sim.elapsed * 1000),
      bestMs: Math.round(this.sim.bestLap * 1000), laps: this.sim.cars[0].laps,
      stats: {...rules.stats}, color: this.garage.color,
    }
    this.share.set(result, this.ghost?.bestThisRace ?? null, this.garage.model.name)
    if (this.ghost) this.ghost.enabled = false
    this.replay.record(this.sim.elapsed, true)
    this.filmTime = 0
    element('film-label').textContent = this.sim.cars[0].eliminated ? '淘汰回放' : '冲线回放'
    this.setMode('cinematic')
    this.filmFrame(0)
  }
  private filmFrame(seconds: number) {
    this.filmTime = Math.min(5, this.filmTime + seconds)
    this.replay.play(this.filmTime / 5)
    this.centerLight(this.positions[0])
    this.rig.celebrate(this.cars[0], this.filmTime, this.track)
    this.renderer.render(this.scene, this.rig.camera)
  }
  private showResult() {
    if (this.mode !== 'cinematic') return
    this.filmFrame(5)
    this.share.capture(this.renderer.domElement)
    this.setMode('finished')
    const rules = this.rules!,
      position = rules.result ?? this.sim.position
    const results: [string, string][] = [
      ['最终名次', position + ' / ' + this.sim.cars.length],
      ['总用时', formatTime(this.sim.elapsed)],
      ['最快单圈', this.sim.bestLap ? formatTime(this.sim.bestLap) : '尚未完成单圈'],
    ]
    if (this.sim.bestLap > 0 && this.sim.bestLap <= this.track.definition.gold)
      results.push(['赛道勋章', '金牌单圈'])
    if (rules.id !== 'classic')
      results.push(
        ['命中对手', String(rules.stats.hits)],
        ['护盾格挡', String(rules.stats.blocks)],
        ['撞碎路障', String(rules.stats.crates)],
        ['腾空飞跃', String(rules.stats.jumps)],
      )
    this.garage.showDialog('finished', results)
    if (rules.chaos) element('dialog-title').textContent = position === 1 ? '生存冠军' : '你已被淘汰'
  }
  private switchCamera() {
    if (this.mode !== 'racing' && this.mode !== 'countdown') return
    this.rig.mode = (this.rig.mode + 1) % 3
    this.snapCamera = true
    if (this.mode === 'racing') this.notify(['追尾视角', '引擎盖视角', '高空视角'][this.rig.mode])
  }
  private notify(message: string) {
    this.toast.textContent = message
    this.toast.hidden = false
    this.toastTime = 1.45
  }
  private resize() {
    const w = Math.max(1, this.stage.clientWidth),
      h = Math.max(1, this.stage.clientHeight)
    this.renderer.setSize(w, h, false)
    this.rig.resize(w, h)
    if (this.mode === 'menu') this.rig.showcase(this.cars[0], this.showroomTime)
    this.renderer.render(this.scene, this.rig.camera)
  }
  private centerLight(position: Vector3) {
    if (!this.keyLight) return
    this.keyLight.target.position.copy(position)
    this.keyLight.position.copy(position).add(this.lightOffset)
  }
  private syncCars(dt: number) {
    this.sim.cars.forEach((state, i) => {
      const car = this.cars[i]
      car.root.visible =
        !state.eliminated && (!state.invulnerable || Math.floor(state.invulnerable * 10) % 2 === 0)
      if (state.eliminated) return
      const { position, tangent, normal } = this.track.sample(
        state.distance,
        state.offset,
        state.shortcut,
      )
      car.root.position.copy(position)
      const rampLift = this.rules?.obstacles?.rampLift(state) ?? 0
      car.root.position.y += state.airborne + rampLift
      this.roadBasis.makeBasis(this.sideAxis.crossVectors(normal, tangent).normalize(), normal, tangent)
      car.root.quaternion.setFromRotationMatrix(this.roadBasis)
      const spin = state.spin > 0 ? Math.PI * 2 * (1 - state.spin / state.spinDuration) : 0
      car.root.rotateY(state.heading + spin)
      if (rampLift > 0) car.root.rotateX(-0.18)
      if (state.airborne > 0.05) car.root.rotateX(-state.jumpVelocity * 0.012)
      car.update(
        dt,
        state.speed,
        state.steer,
        state.braking,
        state.boosting || state.star > 0 || state.trackBoost > 0,
        state.acceleration,
        state.drift,
      )
    })
    this.centerLight(this.positions[0])
  }
  private drawRace(dt: number, throttle: boolean) {
    const car = this.sim.cars[0]
    const traffic = this.sim.cars.some(
      (other) =>
        other !== car &&
        !other.eliminated &&
        other.shortcut === car.shortcut &&
        other.distance < car.distance &&
        car.distance - other.distance < 13 &&
        Math.abs(car.offset - other.offset) < 2.7,
    )
    this.rig.race(
      dt,
      this.cars[0],
      car,
      this.track,
      Math.max(this.sim.hit, Math.min(0.28, car.offroad * Math.abs(car.speed) * 0.009)),
      this.snapCamera,
      traffic,
    )
    this.snapCamera = false
    this.hudClock -= dt
    if (this.hudClock <= 0 || dt === 0) {
      this.hud.update(this.sim, this.positions, colors, throttle)
      if (this.rules) this.battleHud.update(this.sim, this.rules, this.positions, this.rig.camera)
      this.hudClock = 1 / 30
    }
  }
  private advanceRace(dt: number) {
    const input = this.input.read(),
      player = this.sim.cars[0]
    const laps = player.laps
    this.accumulator += dt
    const rules = this.rules!
    while (this.accumulator >= step && !player.finished && rules.result === null) {
      rules.beforeStep()
      this.sim.step(step, input)
      rules.afterStep(step)
      this.accumulator -= step
    }
    this.syncCars(dt)
    this.ghost?.update(this.sim.elapsed, player.laps, this.sim.lastLap, player.distance, this.cars[0].root)
    this.replay.record(this.sim.elapsed)
    if (laps !== player.laps) {
      this.hud.capture(this.sim.lastLap)
      if (!player.finished) {
        this.notify('完成第 ' + player.laps + ' 圈　' + formatTime(this.sim.lastLap))
        this.audio.beep('lap')
      }
    }
    if (this.sim.hit > this.lastHit + 0.07) this.audio.beep('hit')
    this.lastHit = this.sim.hit
    const { gear, rpm } = transmission(player.speed, input.throttle)
    this.audio.drive(player.speed, gear, rpm, input.throttle, player.drift, player.boosting)
    for (const state of this.sim.cars) {
      const active = !state.eliminated && !state.finished
      this.fx[state.id].update(
        dt,
        this.cars[state.id].root,
        state.speed,
        active && state.airborne < 0.1 ? state.drift : 0,
        active && (state.boosting || state.star > 0),
      )
    }
    this.drawRace(dt, input.throttle)
    if (this.goTime > 0 && (this.goTime -= dt) <= 0) this.countdown.hidden = true
    if (this.toastTime > 0 && (this.toastTime -= dt) <= 0) this.toast.hidden = true
    if (player.finished || rules.result !== null) {
      this.drawRace(0, input.throttle)
      this.finish()
    }
  }
  private frame = (now: number) => {
    if (document.hidden) return
    const delta = this.lastTick ? (now - this.lastTick) / 1000 : 0
    this.lastTick = now
    const dt = Math.max(0, Math.min(delta, 0.05))
    if (this.mode === 'paused' || this.mode === 'finished') return
    if (this.mode === 'cinematic') {
      this.time += dt * .3
      this.track.update(this.time)
      this.rules?.finishFrame(dt * .3)
      this.filmFrame(Math.max(0, delta))
      if (this.filmTime >= 5) this.showResult()
      return
    }
    this.time += dt
    if (this.mode === 'menu') this.showroomTime += Math.min(.2, Math.max(0, delta))
    if (this.mode === 'menu' && now - this.lastRender < 1000 / 30) return
    this.lastRender = now
    if (this.mode === 'menu') this.rig.showcase(this.cars[0], this.showroomTime)
    else if (this.mode === 'countdown') {
      this.lights -= dt
      const next = Math.ceil(this.lights)
      if (next !== this.countValue && next > 0) {
        this.countValue = next
        this.countdown.textContent = String(next)
        this.audio.beep('count')
      }
      if (this.lights <= 0) {
        this.setMode('racing')
        this.countdown.textContent = 'GO!'
        this.countdown.hidden = false
        this.goTime = 0.78
        this.audio.beep('go')
      }
      this.drawRace(dt, false)
    } else if (this.mode === 'racing') this.advanceRace(dt)
    this.track.update(this.time)
    if (this.mode !== 'menu' && delta > 0.021) this.slowFrames++
    else this.slowFrames = Math.max(0, this.slowFrames - 1)
    if (this.slowFrames >= 40 && this.pixelRatio > 0.76) {
      this.pixelRatio = Math.max(0.75, this.pixelRatio - 0.2)
      this.renderer.setPixelRatio(this.pixelRatio)
      this.slowFrames = 0
    }
    this.renderer.render(this.scene, this.rig.camera)
  }
}
