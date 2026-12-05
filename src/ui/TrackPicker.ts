import { TRACKS, previewPoints, type TrackDefinition } from '../track/tracks'
import { element, formatTime, readSaved, recordKey } from './Hud'
import type { RaceMode } from '../modes/contracts'
import { TrackPath } from '../track/TrackPath'

const courseColors = ['#ff925c', '#e479ff', '#69d3bc', '#81cfff']
export class TrackPicker {
  private readonly dialog = element<HTMLDialogElement>('track-picker')
  constructor(private pick: (def: TrackDefinition) => void) {
    element('picker-close').onclick = () => this.dialog.close()
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.dialog.close()
    })
  }
  open(selected: string, mode: RaceMode) {
    const grid = element('track-cards')
    grid.replaceChildren()
    TRACKS.forEach((def, i) => {
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'track-card'
      card.dataset.course = def.id
      card.setAttribute('aria-pressed', String(def.id === selected))
      card.style.setProperty('--course', courseColors[i])
      const pb = Number(readSaved(recordKey(def.id, mode)))
      card.innerHTML =
        '<div class="course-atlas"><span>GP / 0' +
        (i + 1) +
        '</span><canvas width="440" height="182" aria-hidden="true"></canvas></div>' +
        '<div class="card-details"><small>' +
        def.english +
        '</small><h3>' +
        def.name +
        '</h3>' +
        '<span class="course-stars" aria-label="难度 ' +
        def.stars +
        ' 星">' +
        '★'.repeat(def.stars) +
        '☆'.repeat(5 - def.stars) +
        '</span>' +
        '<p>' +
        def.description +
        '</p><dl><div><dt>金牌目标</dt><dd>' +
        formatTime(def.gold) +
        '</dd></div>' +
        '<div><dt>本模式最佳</dt><dd>' +
        (pb > 0 ? formatTime(pb) : '--:--.---') +
        '</dd></div></dl></div>'
      const ctx = card.querySelector('canvas')!.getContext('2d')!
      const shape = previewPoints(def)
      const extent = (v: number[]) => Math.max(...v) - Math.min(...v)
      const rotate = extent(shape.map((p) => p.z)) > extent(shape.map((p) => p.x))
      const planar = (p: { x: number; z: number }) => (rotate ? { x: p.z, z: -p.x } : p)
      const points = shape.map(planar),
        xs = points.map((p) => p.x),
        zs = points.map((p) => p.z)
      const minX = Math.min(...xs),
        maxX = Math.max(...xs),
        minZ = Math.min(...zs),
        maxZ = Math.max(...zs)
      const scale = Math.min(345 / Math.max(1, maxX - minX), 145 / Math.max(1, maxZ - minZ))
      const x = (v: number) => 220 - (v - (minX + maxX) * 0.5) * scale,
        y = (v: number) => 97 - (v - (minZ + maxZ) * 0.5) * scale
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.beginPath()
      points.forEach((p, n) => (n ? ctx.lineTo(x(p.x), y(p.z)) : ctx.moveTo(x(p.x), y(p.z))))
      ctx.closePath()
      ctx.strokeStyle = courseColors[i]
      ctx.lineWidth = 6
      ctx.stroke()
      if (def.shortcut) {
        const cut = new TrackPath(def).shortcutPoints.map(planar)
        ctx.beginPath()
        ctx.lineWidth = 3
        ctx.setLineDash([6, 4])
        ctx.strokeStyle = '#67cfd7'
        cut.forEach((p, n) => (n ? ctx.lineTo(x(p.x), y(p.z)) : ctx.moveTo(x(p.x), y(p.z))))
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.fillStyle = '#fff5dc'
      ctx.beginPath()
      ctx.arc(x(points[0].x), y(points[0].z), 6, 0, Math.PI * 2)
      ctx.fill()
      card.onclick = () => {
        this.dialog.close()
        this.pick(def)
      }
      grid.append(card)
    })
    this.dialog.showModal()
    grid.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
  }
}
