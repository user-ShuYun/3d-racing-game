import type { Vector3 } from 'three'
import type { RaceSimulation } from '../physics/RaceSimulation'
import type { RaceMode } from '../modes/contracts'

export const recordKey = (id: string, mode: RaceMode) => 'course.v2.' + id + '.' + mode + '.bestLap'

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}
export function readSaved(key: string) {
  try {
    return localStorage.getItem('apexline.' + key)
  } catch {
    return null
  }
}
export function save(key: string, value: string) {
  try {
    localStorage.setItem('apexline.' + key, value)
  } catch {
    /* Storage can be unavailable in private windows. */
  }
}
export function formatTime(seconds: number) {
  const ms = Math.round(Math.max(0, seconds) * 1000)
  return (
    String(Math.floor(ms / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
export function transmission(speed: number, throttle: boolean) {
  const kmh = Math.abs(speed) * 3.6
  const thresholds = [0, 44, 84, 124, 164, 204]
  const gear = speed < -0.4 ? -1 : kmh < 1 && !throttle ? 0 : thresholds.filter((v) => kmh >= v).length
  const rpm = Math.min(
    1,
    gear > 0 ? 0.32 + ((kmh - thresholds[gear - 1]) / (gear === 6 ? 78 : 43)) * 0.68 : 0.15 + kmh / 62,
  )
  return { kmh, gear, rpm }
}

export class Hud {
  private nodes = Object.fromEntries(
    ['rank', 'lap', 'lap-time', 'best-time', 'speed', 'gear', 'rpm', 'nitro-bar', 'nitro-value'].map(
      (k) => [k, element(k)],
    ),
  )
  private readonly canvas = element<HTMLCanvasElement>('minimap')
  private readonly map = document.createElement('canvas')
  private readonly ctx = this.canvas.getContext('2d')!
  private readonly mapX: (x: number) => number
  private readonly mapY: (z: number) => number
  record = 0
  private key = ''
  setRecord(id: string, mode: RaceMode) {
    this.key = recordKey(id, mode)
    this.record = Number(readSaved(this.key)) || 0
  }

  constructor(points: Vector3[], shortcut: Vector3[] = []) {
    const xs = points.map((p) => p.x),
      zs = points.map((p) => p.z)
    const x1 = Math.min(...xs),
      x2 = Math.max(...xs),
      z1 = Math.min(...zs),
      z2 = Math.max(...zs)
    const w = (this.map.width = this.canvas.width),
      h = (this.map.height = this.canvas.height)
    const scale = Math.min((w - 34) / (x2 - x1), (h - 27) / (z2 - z1))
    this.mapX = (x) => w / 2 - (x - (x1 + x2) / 2) * scale
    this.mapY = (z) => h / 2 - (z - (z1 + z2) / 2) * scale
    const c = this.map.getContext('2d')!
    c.lineJoin = 'round'
    c.lineCap = 'round'
    c.beginPath()
    points.forEach((p, i) => {
      const method = i ? 'lineTo' : 'moveTo'
      c[method](this.mapX(p.x), this.mapY(p.z))
    })
    c.closePath()
    c.lineWidth = 7
    c.strokeStyle = '#979490'
    c.stroke()
    c.lineWidth = 3
    c.strokeStyle = '#34363a'
    c.stroke()
    if (shortcut.length) {
      c.beginPath()
      c.setLineDash([4, 3])
      c.strokeStyle = '#72d9ce'
      c.lineWidth = 2.5
      shortcut.forEach((p, i) =>
        i ? c.lineTo(this.mapX(p.x), this.mapY(p.z)) : c.moveTo(this.mapX(p.x), this.mapY(p.z)),
      )
      c.stroke()
      c.setLineDash([])
    }
    c.fillStyle = '#fff1d9'
    c.fillRect(this.mapX(points[0].x) - 6, this.mapY(points[0].z) - 1.5, 12, 3)
  }
  capture(lap: number) {
    if (lap > 0 && (!this.record || lap < this.record)) {
      this.record = lap
      save(this.key, String(lap))
    }
  }
  update(sim: RaceSimulation, positions: Vector3[], colors: string[], throttle: boolean) {
    const player = sim.cars[0],
      n = this.nodes,
      { kmh, gear, rpm } = transmission(player.speed, throttle)
    const write = (key: string, value: string) => {
      if (n[key].textContent !== value) n[key].textContent = value
    }
    write('rank', String(sim.position))
    write('lap', String(player.laps + (player.finished ? 0 : 1)))
    write('lap-time', formatTime(sim.lapTime))
    write('best-time', this.record ? formatTime(this.record) : '--:--.---')
    write('speed', String(Math.round(kmh)).padStart(3, '0'))
    write('gear', gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear))
    write('nitro-value', Math.round(player.nitro) + '%')
    n.rpm.style.transform = 'scaleX(' + rpm + ')'
    n['nitro-bar'].style.transform = 'scaleX(' + player.nitro / 100 + ')'
    const c = this.ctx
    c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    c.drawImage(this.map, 0, 0)
    for (let i = positions.length - 1; i >= 0; i--) {
      if (sim.cars[i].eliminated) continue
      const x = this.mapX(positions[i].x),
        y = this.mapY(positions[i].z)
      c.beginPath()
      c.arc(x, y, i === 0 ? 6.5 : 4.4, 0, Math.PI * 2)
      c.fillStyle = i === 0 ? '#ff7545' : colors[i]
      c.fill()
      c.strokeStyle = i === 0 ? '#fff2d6' : '#292829'
      c.lineWidth = i === 0 ? 2.4 : 1.2
      c.stroke()
    }
  }
}
