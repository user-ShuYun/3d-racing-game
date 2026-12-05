import * as THREE from 'three'

export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function canvas(width: number, height: number) {
  const el = document.createElement('canvas')
  el.width = width
  el.height = height
  return el.getContext('2d')!
}

function map(ctx: CanvasRenderingContext2D, repeat = true) {
  const tex = new THREE.CanvasTexture(ctx.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

export function asphaltTexture() {
  const ctx = canvas(512, 512)
  const random = seeded(1458)
  const pixels = ctx.createImageData(512, 512)
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (x + y * 512) * 4
      const rub =
        4.5 * Math.pow(Math.cos(((x + 7 * Math.sin((y / 512) * Math.PI * 2)) / 512) * Math.PI * 4), 8)
      const grain = 104 + (random() - 0.52) * 32 + (random() > 0.99 ? 21 : 0) - rub
      pixels.data[i] = grain
      pixels.data[i + 1] = grain - 2
      pixels.data[i + 2] = grain + 5
      pixels.data[i + 3] = 255
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return map(ctx)
}

export function curbTexture() {
  const ctx = canvas(96, 256)
  const random = seeded(8831)
  ctx.fillStyle = '#e9dccb'
  ctx.fillRect(0, 0, 96, 128)
  ctx.fillStyle = '#c4473c'
  ctx.fillRect(0, 128, 96, 128)
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = random() > 0.5 ? 'rgba(53,35,49,.15)' : 'rgba(251,243,225,.20)'
    ctx.fillRect(random() * 96, random() * 256, random() * 2.5, 1)
  }
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = 'rgba(82,58,69,.13)'
    ctx.fillRect(0, y, 96, 2)
  }
  return map(ctx)
}

export function checkerTexture() {
  const ctx = canvas(128, 128)
  ctx.fillStyle = '#eee3d0'
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = '#282735'
  ctx.fillRect(0, 0, 64, 64)
  ctx.fillRect(64, 64, 64, 64)
  return map(ctx)
}

// A seamless faceted horizon wraps around the camera. Every skyline point is
// periodic, including the displaced vertices on the lower mountain faces.
export function coastHorizon() {
  const width = 4096,
    height = 256
  const ctx = canvas(width, height),
    random = seeded(71983)
  const pixelY = (elevation: number) => ((0.155 - elevation) * height) / 0.2
  const color = (base: number[], light: number) =>
    'rgb(' + base.map((c) => Math.round(THREE.MathUtils.clamp(c * light, 0, 255))).join(',') + ')'
  const poly = (p: number[][], fill: string) => {
    ctx.fillStyle = fill
    ctx.strokeStyle = fill
    ctx.lineWidth = 0.7
    ctx.beginPath()
    p.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  function mountains(count: number, floor: number, amplitude: number, base: number[], contrast: number) {
    const bands = [8, 19, 56, 112].map((n) => Array.from({ length: n }, () => random()))
    const periodic = (values: number[], t: number) => {
      const a = (((t % 1) + 1) % 1) * values.length,
        i = Math.floor(a) % values.length
      return THREE.MathUtils.lerp(values[i], values[(i + 1) % values.length], a - Math.floor(a))
    }
    const top: number[][] = [],
      mid: number[][] = [],
      foot: number[][] = []
    for (let i = 0; i < count; i++) {
      const t = i / count,
        w = width / count
      const noise = bands.reduce((n, band, j) => n + periodic(band, t) * [0.42, 0.31, 0.19, 0.08][j], 0)
      const crest =
        1 - Math.abs(Math.sin(t * 37 * Math.PI + count * 0.21 + 1.1 * Math.sin(t * 12 * Math.PI)))
      const headland = (center: number, spread: number) => Math.max(0, 1 - Math.abs(t - center) / spread)
      const bay = Math.min(1, Math.abs(t - 0.396) / 0.024)
      const silhouette =
        0.72 * noise + 0.45 * crest + 0.39 * headland(0.372, 0.018) + 0.27 * headland(0.434, 0.015)
      const h = floor + amplitude * silhouette * (0.18 + 0.82 * bay)
      const x = i * w
      top.push([x, pixelY(h)])
      mid.push([x + (random() - 0.5) * w * 1.24, pixelY(h * (0.3 + random() * 0.22) - 0.003)])
      foot.push([x + (random() - 0.5) * w * 1.4, height + 4])
    }
    const node = (row: number[][], i: number) => [
      row[(i + count) % count][0] + Math.floor(i / count) * width,
      row[(i + count) % count][1],
    ]
    for (let i = -1; i <= count; i++) {
      const a = node(top, i),
        b = node(top, i + 1),
        c = node(mid, i),
        d = node(mid, i + 1)
      const e = node(foot, i),
        f = node(foot, i + 1)
      const slope = THREE.MathUtils.clamp((b[1] - a[1]) / (b[0] - a[0]), -1, 1)
      const tilt = (c[0] - a[0]) / (width / count)
      const lit = 1 + contrast * (slope * 0.9 + tilt * 0.25)
      poly([a, b, c], color(base, lit))
      poly([b, d, c], color(base, lit - contrast * (0.44 + tilt * 0.6)))
      poly([c, d, e], color(base, 1 - contrast * (0.34 + tilt * 0.22)))
      poly([d, f, e], color(base, 1 - contrast * (0.8 + tilt * 0.2)))
    }
  }
  mountains(260, 0.012, 0.094, [182, 137, 152], 0.069)
  mountains(172, 0.006, 0.067, [163, 123, 144], 0.105)
  mountains(186, -0.004, 0.046, [142, 110, 135], 0.13)
  for (const middle of [0.427, 0.455, 0.734, 0.122]) {
    for (let i = 0; i < 46; i++) {
      const x = (middle + (random() - 0.5) * 0.022) * width
      const w = 1.0 + random() * 4.1
      const rise = 0.003 + Math.pow(random(), 2) * 0.021
      const top = pixelY(0.011 + rise)
      ctx.fillStyle = color([135, 108, 131], 0.91 + random() * 0.12)
      ctx.fillRect(x, top, w, pixelY(-0.005) - top)
      if (i % 8 === 0) ctx.fillRect(x + w * 0.45, top - 2, 0.65, 2)
    }
  }
  mountains(246, -0.009, 0.03, [120, 97, 124], 0.093)
  const tex = map(ctx, false)
  tex.wrapS = THREE.RepeatWrapping
  tex.colorSpace = THREE.NoColorSpace
  return tex
}

export function signTexture(title: string, subtitle: string) {
  const ctx = canvas(1024, 160)
  ctx.fillStyle = '#242534'
  ctx.fillRect(0, 0, 1024, 160)
  ctx.fillStyle = '#fe6b35'
  for (let i = 0; i < 4; i++) {
    const x = i * 21 - 24
    ctx.beginPath()
    ctx.moveTo(x, 118)
    ctx.lineTo(x + 14, 118)
    ctx.lineTo(x + 71, 21)
    ctx.lineTo(x + 57, 21)
    ctx.fill()
  }
  ctx.font = 'italic 900 70px Arial, sans-serif'
  ctx.fillStyle = '#fff1d8'
  ctx.textAlign = 'center'
  ctx.fillText(title, 525, 82, 800)
  ctx.font = '700 21px monospace'
  ctx.fillStyle = '#ffb986'
  ctx.fillText(subtitle, 518, 125)
  ctx.fillStyle = '#fc773a'
  ctx.fillRect(0, 153, 1024, 7)
  return map(ctx, false)
}
