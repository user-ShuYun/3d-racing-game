import { drawIcon, initIcons } from './icons'
import { element, readSaved, save } from './Hud'
import type { Difficulty } from '../physics/RaceSimulation'
import { MODES, type RaceMode } from '../modes/contracts'
import { TRACKS, type TrackDefinition } from '../track/tracks'
import { TrackPicker } from './TrackPicker'
import { CAR_MODELS, type CarModel } from '../entities/RaceCar'
import type { ChallengeResult } from '../challenge/ghost'

const paints = [
  ['象牙白', '#e6d9ba'],
  ['熔岩橙', '#e85832'],
  ['竞速红', '#b9314b'],
  ['海湾蓝', '#4797ab'],
  ['落日紫', '#8d77ad'],
] as const
type GarageActions = {
  start: () => void
  color: (value: string) => void
  sound: (muted: boolean) => void
  resume: () => void
  menu: () => void
  pause: () => void
  camera: () => void
  track: (def: TrackDefinition) => void
  item: () => void
  model: (model: CarModel) => void
  poster: () => void
  copy: () => void
  eventChanged: () => void
}

export class Garage {
  difficulty: Difficulty = 'normal'
  color: string = paints[0][1]
  muted = readSaved('muted') === 'true'
  mode: RaceMode = MODES.find((m) => m.id === readSaved('raceMode'))?.id ?? 'classic'
  course = TRACKS.find((t) => t.id === readSaved('track')) ?? TRACKS[0]
  model = CAR_MODELS.find(m => m.id === readSaved('model')) ?? CAR_MODELS[0]
  private dialog = element('dialog')
  constructor(private actions: GarageActions) {
    initIcons()
    const modelSelect = element<HTMLSelectElement>('vehicle-model')
    for (const m of CAR_MODELS) modelSelect.add(new Option(m.name + '  /  ' + m.english, m.id))
    modelSelect.value = this.model.id
    const changeModel = () => {
      this.model = CAR_MODELS.find(m => m.id === modelSelect.value)!
      actions.model(this.model.id)
      save('model', this.model.id)
    }
    modelSelect.onchange = changeModel
    changeModel()
    const palette = element('colors')
    for (const [label, color] of paints) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'swatch'
      b.style.setProperty('--paint', color)
      b.setAttribute('aria-label', label)
      b.title = label
      b.dataset.paint = color
      palette.append(b)
      b.addEventListener('click', () => this.setPaint(color))
    }
    const savedColor = readSaved('paint')
    this.setPaint(paints.find((p) => p[1] === savedColor)?.[1] ?? paints[0][1])
    element('difficulties').addEventListener('click', (e) => {
      const diff = (e.target as HTMLElement).closest<HTMLElement>('[data-diff]')?.dataset.diff
      if (diff === 'easy' || diff === 'normal' || diff === 'hard' || diff === 'master')
        this.setDifficulty(diff)
    })
    const difficulty = readSaved('difficulty')
    this.setDifficulty(
      difficulty === 'easy' || difficulty === 'hard' || difficulty === 'master' ? difficulty : 'normal',
    )
    const select = element<HTMLSelectElement>('race-mode')
    for (const m of MODES) select.add(new Option(m.name, m.id))
    select.value = this.mode
    const displayMode = () => {
      this.mode = MODES.find((m) => m.id === select.value)!.id
      save('raceMode', this.mode)
      select.title = MODES.find((m) => m.id === this.mode)!.hint
      element('format-label').textContent = this.mode === 'chaos' ? '末位淘汰 · 25s' : '3 圈'
      actions.eventChanged()
    }
    select.onchange = displayMode
    displayMode()
    const picker = new TrackPicker((def) => {
      this.course = def
      save('track', def.id)
      this.displayTrack()
      actions.track(def)
    })
    element('choose-track').onclick = () => picker.open(this.course.id, this.mode)
    element('inventory').onclick = () => actions.item()
    this.displayTrack()
    element('start').onclick = () => actions.start()
    element('camera').onclick = () => actions.camera()
    element('pause').onclick = () => actions.pause()
    element('sound').onclick = () => {
      this.muted = !this.muted
      this.soundLabel()
      save('muted', String(this.muted))
      actions.sound(this.muted)
    }
    this.soundLabel()
    const fullscreen = element<HTMLButtonElement>('fullscreen')
    fullscreen.hidden = !document.fullscreenEnabled
    fullscreen.onclick = () => {
      const action = document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      void action.catch(() => {
        fullscreen.title = '当前窗口未允许全屏'
      })
    }
    document.addEventListener('fullscreenchange', () => {
      fullscreen.ariaLabel = fullscreen.title = document.fullscreenElement ? '退出全屏' : '进入全屏'
      drawIcon(fullscreen.querySelector('i')!, document.fullscreenElement ? 'contract' : 'expand')
    })
    this.dialog.addEventListener('click', (event) => {
      const action = (event.target as HTMLElement).closest<HTMLElement>('button')?.dataset.action
      if (action === 'resume' || action === 'start' || action === 'menu' || action === 'poster' || action === 'copy') actions[action]()
    })
  }
  setEvent(result: ChallengeResult) {
    this.setDifficulty(result.difficulty)
    const mode = element<HTMLSelectElement>('race-mode')
    mode.value = result.mode
    mode.dispatchEvent(new Event('change'))
    if (this.course.id !== result.track) {
      this.course = TRACKS.find(t => t.id === result.track)!
      save('track', this.course.id)
      this.displayTrack()
      this.actions.track(this.course)
    }
  }
  private setPaint(color: string) {
    this.color = color
    this.actions.color(color)
    save('paint', color)
    element('paint-name').textContent = paints.find((p) => p[1] === color)![0]
    element('colors')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.paint === color)))
  }
  private displayTrack() {
    const i = TRACKS.indexOf(this.course)
    const words = [
      ['SUNSET', 'CIRCUIT'],
      ['NEON', 'OVERPASS'],
      ['MIDNIGHT', 'TOUGE'],
      ['GLACIER', 'RUN'],
    ][i]
    document.querySelectorAll('h1 span').forEach((s, n) => (s.textContent = words[n]))
    element('course-title').textContent = this.course.name
    element('series-title').textContent = [
      'PACIFIC COAST SERIES',
      'NEON CITY SERIES',
      'MOUNTAIN PASS SERIES',
      'ALPINE ICE SERIES',
    ][i]
    element('track-index').textContent = '0' + (i + 1) + ' / 04'
  }
  private setDifficulty(diff: Difficulty) {
    this.difficulty = diff
    save('difficulty', diff)
    element('difficulties')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.diff === diff)))
  }
  private soundLabel() {
    const button = element('sound')
    button.querySelector('span')!.textContent = this.muted ? '已静音' : '声音开启'
    button.setAttribute('aria-pressed', String(this.muted))
    button.ariaLabel = this.muted ? '开启声音' : '静音'
    drawIcon(button.querySelector('i')!, this.muted ? 'mute' : 'volume')
  }
  showDialog(mode: 'paused' | 'finished', results?: [string, string][]) {
    const paused = mode === 'paused'
    const stats =
      results?.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') ?? ''
    this.dialog.innerHTML =
      '<span class="dialog-kicker">' +
      (paused ? 'PIT STOP' : 'CHECKERED FLAG') +
      '</span><h2 id="dialog-title">' +
      (paused ? '比赛暂停' : '完赛结算') +
      '</h2>' +
      (stats ? '<dl class="results">' + stats + '</dl>' : '') +
      '<div class="dialog-actions">' +
      (paused ? '<button data-action="resume">继续比赛</button>' :
        '<div class="result-share"><button data-action="poster">生成战绩海报</button><button data-action="copy">复制挑战口令</button></div>') +
      '<button data-action="start">' +
      (paused ? '重新开始' : '再来一局') +
      '</button><button data-action="menu">返回主菜单</button></div>'
    element('overlay').hidden = false
    this.dialog.querySelector('button')?.focus({ preventScroll: true })
  }
}
