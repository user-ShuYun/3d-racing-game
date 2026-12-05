import * as THREE from 'three'
import { Bodywork, type Point } from './Bodywork'
import { buildGarageModel, dimensions, wheelDetail, type CarModel, type Surfaces } from './garageModels'
import { themeReflectionImages,type ReflectionCourse } from './trackReflections'
export { CAR_MODELS, type CarModel } from './garageModels'

const WHEEL_RADIUS = 0.358
const AXLES = [-1.39, 1.36]
const mix = THREE.MathUtils.lerp
let reflection: THREE.CanvasTexture | undefined
let contactTexture: THREE.CanvasTexture | undefined
let glassTexture: THREE.CanvasTexture | undefined
let wheelPrototype: THREE.Group | undefined
let activeCourse:ReflectionCourse='coast'
let coastImages:{sky:HTMLCanvasElement;glass:HTMLCanvasElement}|undefined

/** All vehicles share one active course and one roughness-filtered environment. */
export function setCarEnvironment(id:ReflectionCourse) {
  if(activeCourse===id)return
  const sky=reflectionMap(),glass=reflectedHorizon()
  coastImages??={sky:sky.image,glass:glass.image}
  const next=id==='coast'?coastImages:themeReflectionImages(id)
  // Disposing the source releases Three.js's cached PMREM before the new
  // panorama is filtered. Every existing body/wheel material keeps its binding.
  sky.dispose()
  sky.image=next.sky;sky.needsUpdate=true
  glass.image=next.glass;glass.needsUpdate=true
  activeCourse=id
}

/** Small sky reflection generated locally, including warm horizons on both sides. */
function reflectionMap() {
  if (reflection) return reflection
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const sky = ctx.createLinearGradient(0, 0, 0, 128)
  for (const [t, color] of [
    [0, '#687caa'],
    [0.24, '#8798be'],
    [0.4, '#cfadbd'],
    [0.49, '#ffcc9a'],
    [0.53, '#453b55'],
    [0.64, '#4a4754'],
    [1, '#8a706b'],
  ] as const)
    sky.addColorStop(t, color)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 256, 128)
  ctx.fillStyle = '#fff0cf'
  ctx.fillRect(82, 50, 12, 10)
  reflection = new THREE.CanvasTexture(canvas)
  reflection.mapping = THREE.EquirectangularReflectionMapping
  reflection.colorSpace = THREE.SRGBColorSpace
  return reflection
}

function surface(metalness: number, roughness: number, envMapIntensity: number) {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness,
    roughness,
    envMap: reflectionMap(),
    envMapIntensity,
    side: THREE.DoubleSide,
  })
}

function reflectedHorizon() {
  if (glassTexture) return glassTexture
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const c = canvas.getContext('2d')!
  const sky = c.createLinearGradient(14, 0, 54, 128)
  sky.addColorStop(0, '#697f9f')
  sky.addColorStop(0.44, '#9ea3bb')
  sky.addColorStop(0.78, '#d3b8bd')
  sky.addColorStop(0.93, '#e7bcab')
  sky.addColorStop(1, '#777484')
  c.fillStyle = sky
  c.fillRect(0, 0, 256, 128)
  // Distant ridgeline and long stratus streaks reflected in the tinted windscreen.
  c.fillStyle = '#797788'
  c.beginPath()
  c.moveTo(0, 116)
  for (let x = 0; x <= 256; x += 9) {
    c.lineTo(x, 112 - 0.024 * x - 5 * Math.sin(x * 0.041) - 3 * Math.sin(x * 0.068 + 1))
  }
  c.lineTo(256, 128)
  c.lineTo(0, 128)
  c.fill()
  for (let j = 0; j < 4; j++) {
    const x = 35 + j * 48,
      y = 58 + j * 7
    c.fillStyle = 'rgba(241,215,213,.23)'
    c.beginPath()
    c.moveTo(x - 26, y + 4)
    c.quadraticCurveTo(x, y - 2, x + 42, y - 5)
    c.quadraticCurveTo(x + 6, y + 1, x - 26, y + 4)
    c.fill()
  }
  glassTexture = new THREE.CanvasTexture(canvas)
  glassTexture.colorSpace = THREE.SRGBColorSpace
  return glassTexture
}

function groundShadow() {
  if (!contactTexture) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(12,12,23,0.85)')
    g.addColorStop(0.65, 'rgba(14,13,22,0.6)')
    g.addColorStop(1, 'rgba(15,13,22,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    contactTexture = new THREE.CanvasTexture(canvas)
    contactTexture.colorSpace = THREE.SRGBColorSpace
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.95, 5.75),
    new THREE.MeshBasicMaterial({
      map: contactTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.022
  return mesh
}

// z, half width, central deck height, shoulder height
const SECTIONS = [
  [-2.26, 0.89, 0.745, 0.71],
  [-2.13, 1.02, 0.86, 0.84],
  [-1.68, 1.06, 0.905, 0.91],
  [-1.1, 1.055, 0.923, 0.895],
  [-0.65, 1.005, 0.895, 0.845],
  [0.22, 0.973, 0.865, 0.823],
  [0.74, 0.98, 0.814, 0.796],
  [1.34, 1.025, 0.733, 0.777],
  [1.66, 1.012, 0.668, 0.739],
  [1.98, 0.961, 0.594, 0.655],
  [2.19, 0.882, 0.535, 0.55],
  [2.26, 0.82, 0.48, 0.484],
]

function section(z: number) {
  const i = SECTIONS.findIndex((row) => row[0] >= z)
  if (i <= 0) return SECTIONS[i < 0 ? SECTIONS.length - 1 : 0].slice(1)
  const a = SECTIONS[i - 1],
    b = SECTIONS[i]
  const t = (z - a[0]) / (b[0] - a[0])
  return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)]
}

function wheelCut(z: number) {
  const distance = Math.min(...AXLES.map((axle) => Math.abs(z - axle)))
  if (distance <= 0.427) return 0.355 + Math.sqrt(Math.max(0, 0.427 ** 2 - distance ** 2))
  return mix(0.355, 0.224, THREE.MathUtils.clamp((distance - 0.427) / 0.037, 0, 1))
}

function buildHull(body: Bodywork, paint: THREE.Material, trim: THREE.Material) {
  const stations = new Set(SECTIONS.map((row) => row[0]))
  for (const axle of AXLES) {
    for (let j = 0; j <= 14; j++) stations.add(axle + 0.427 * Math.cos((j * Math.PI) / 14))
    stations.add(axle - 0.464)
    stations.add(axle + 0.464)
  }
  const rows = [...stations].sort((a, b) => a - b)
  const outline = (z: number, side: number): Point[] => {
    const [w, top, shoulder] = section(z)
    const base = wheelCut(z),
      edge = Math.max(shoulder, base + 0.071)
    return [
      [0, top, z],
      [side * w * 0.69, top - 0.009, z],
      [side * w * 0.905, edge + 0.012, z],
      [side * w, edge - 0.032, z],
      [side * (w + 0.008), Math.max(edge - 0.11, base + 0.033), z],
      [side * (w - 0.011), base, z],
      [side * (w - 0.112), base + 0.012, z],
    ]
  }
  for (const side of [-1, 1]) {
    const normal = (z: number, band: number, edge: number): Point => {
      const row = outline(z, side)
      const step = 0.038
      const left = outline(Math.max(rows[0], z - step), side)
      const right = outline(Math.min(rows[rows.length - 1], z + step), side)
      const across = new THREE.Vector3(...row[band + 1]).sub(new THREE.Vector3(...row[band]))
      const along = new THREE.Vector3(...right[edge]).sub(new THREE.Vector3(...left[edge]))
      return across.cross(along).normalize().toArray() as Point
    }
    for (let i = 1; i < rows.length; i++) {
      const za = rows[i - 1],
        zb = rows[i]
      const a = outline(za, side),
        b = outline(zb, side)
      for (let j = 0; j < 3; j++) {
        body.smoothQuad(
          [a[j], a[j + 1], b[j + 1], b[j]],
          [normal(za, j, j), normal(za, j, j + 1), normal(zb, j, j + 1), normal(zb, j, j)],
          paint,
        )
      }
      for (let j = 3; j < 6; j++)
        body.quad(a[j], a[j + 1], b[j + 1], b[j], j === 5 ? trim : paint, j === 5 ? 0x302e36 : 0xffffff)
    }
    // Return faces behind the arches keep the wheel wells dark from low angles.
    for (const axle of AXLES) {
      const x = side * 0.858
      for (let i = 0; i < 18; i++) {
        const a = (i * Math.PI) / 18,
          b = ((i + 1) * Math.PI) / 18
        body.triangle(
          [x, 0.3, axle],
          [x, 0.37 + 0.43 * Math.sin(a), axle + 0.43 * Math.cos(a)],
          [x, 0.37 + 0.43 * Math.sin(b), axle + 0.43 * Math.cos(b)],
          trim,
          0x171820,
        )
      }
    }
  }
  body.box([0, 0.265, -0.02], [1.72, 0.15, 4.27], trim, 0x292a32)
  for (const [z, w, top, lower] of [
    [2.259, 0.82, 0.481, 0.25],
    [-2.257, 0.89, 0.743, 0.26],
  ]) {
    body.quad([-w, top, z], [w, top, z], [w * 0.96, lower, z], [-w * 0.96, lower, z], paint)
  }
}

function buildCabin(
  body: Bodywork,
  paint: THREE.Material,
  trim: THREE.Material,
  metal: THREE.Material,
  glass: THREE.Material,
) {
  const roofZ = -0.18,
    roofWidth = 0.659,
    roofY = 1.235
  const baseZ = 0.715,
    baseWidth = 0.824,
    baseY = 0.833
  // A continuous windshield, with a dusky horizon reflected across the curved panel.
  const pane = (t: number, s: number): Point => [
    s * mix(baseWidth, roofWidth, t),
    mix(baseY, roofY, t) + 0.023 * (1 - s * s),
    mix(baseZ, roofZ, t) + 0.068 * (1 - s * s),
  ]
  for (let i = 0; i < 10; i++) {
    const a = i / 10,
      b = (i + 1) / 10
    const tone = 0xa0aabd
    for (let j = 0; j < 4; j++) {
      const s = -1 + j * 0.5
      body.quad(pane(a, s), pane(a, s + 0.5), pane(b, s + 0.5), pane(b, s), glass, tone)
    }
  }
  for (let j = 0; j < 4; j++) {
    const s = -1 + j * 0.5
    body.beam(pane(0, s), pane(0, s + 0.5), 0.034, trim, 0x262731)
  }
  const rearRoot = -0.781
  body.quad(
    [-roofWidth, roofY, roofZ],
    [roofWidth, roofY, roofZ],
    [0.665, 1.266, -0.34],
    [-0.665, 1.266, -0.34],
    paint,
  )
  body.quad(
    [-0.665, 1.266, -0.34],
    [0.665, 1.266, -0.34],
    [0.67, 1.255, rearRoot],
    [-0.67, 1.255, rearRoot],
    paint,
  )
  body.quad(
    [-0.67, 1.248, rearRoot],
    [0.67, 1.248, rearRoot],
    [0.773, 0.926, -1.53],
    [-0.773, 0.926, -1.53],
    glass,
    0x434956,
  )
  for (const side of [-1, 1]) {
    const P = (x: number, y: number, z: number): Point => [side * x, y, z]
    const a = P(baseWidth, baseY, baseZ),
      b = P(roofWidth, roofY, roofZ)
    const c = P(0.67, 1.248, rearRoot),
      d = P(0.832, 0.925, -1.21),
      e = P(0.862, 0.858, -0.7)
    body.quad(a, b, c, e, glass, 0x515a71)
    body.triangle(c, d, e, glass, 0x40485d)
    body.beam(a, b, 0.055, paint)
    body.beam(b, c, 0.052, paint)
    body.beam(a, e, 0.046, trim, 0x272630)
    body.beam(c, e, 0.052, trim, 0x272630)
    body.beam(e, d, 0.037, trim, 0x25252c)
    body.quad(c, d, P(0.934, 0.905, -1.69), P(0.772, 1.194, -0.86), paint)
    body.beam(a, e, 0.016, metal, 0xb4a79b)
    // A mirror shell with forward-facing colour and rear silvered glass.
    body.beam(P(0.845, 0.873, 0.43), P(1.012, 0.951, 0.4), 0.04, trim, 0x272a32)
    const m1 = P(0.938, 0.93, 0.331),
      m2 = P(1.108, 0.93, 0.331),
      m3 = P(1.1, 1.005, 0.326),
      m4 = P(0.95, 1.013, 0.322)
    const cap: Point[] = [
      P(0.959, 0.948, 0.505),
      P(1.089, 0.946, 0.466),
      P(1.086, 0.989, 0.459),
      P(0.96, 0.999, 0.479),
    ]
    body.quad(m1, m2, cap[1], cap[0], trim, 0x36353c)
    body.quad(m2, m3, cap[2], cap[1], paint)
    body.quad(m3, m4, cap[3], cap[2], paint)
    body.quad(m4, m1, cap[0], cap[3], paint)
    body.quad(cap[0], cap[1], cap[2], cap[3], paint)
    body.quad(m1, m2, m3, m4, metal, 0xb2b4bf)
  }
  // Rear engine cover louvers.
  for (let i = 0; i < 8; i++) {
    const z = -1.56 - i * 0.067
    const y = section(z)[1] + 0.014
    body.box([0, y, z], [1.4 - i * 0.022, 0.019, 0.032], trim, 0x373741)
  }
}

function buildDetails(
  body: Bodywork,
  paint: THREE.Material,
  trim: THREE.Material,
  metal: THREE.Material,
  lamp: THREE.Material,
  rear: THREE.Material,
) {
  for (const side of [-1, 1]) {
    const P = (x: number, y: number, z: number): Point => [side * x, y, z]
    const skin = (y: number, z: number, extra = 0.018): Point => P(section(z)[0] + extra, y, z)
    // Recessed trapezoid and the five horizontal blades characteristic of an 80s exotic.
    body.quad(
      skin(0.745, -0.936),
      skin(0.737, 0.618),
      skin(0.425, -0.04),
      skin(0.377, -0.971),
      trim,
      0x23252e,
    )
    for (let i = 0; i < 5; i++) {
      const t = i / 4
      const yf = mix(0.423, 0.712, t),
        zf = mix(-0.045, 0.528, t),
        zr = mix(-0.955, -0.93, t)
      const yr = mix(0.388, 0.72, t)
      body.quad(
        skin(yf, zf, 0.032),
        skin(yr, zr, 0.032),
        skin(yr + 0.014, zr, 0.03),
        skin(yf + 0.014, zf, 0.03),
        paint,
      )
    }
    body.beam(skin(0.795, -0.85), skin(0.784, 0.605), 0.009, trim, 0x655e60)
    body.box(P(1.021, 0.792, -0.46), [0.035, 0.026, 0.134], trim, 0x393840)
    body.box(P(1.021, 0.337, 0.04), [0.075, 0.089, 1.75], paint)
    body.box(P(1.023, 0.266, 0.04), [0.087, 0.04, 1.78], trim, 0x31313a)
    // Raised clamshell lamps with a painted trailing cover and two sealed-beam lenses.
    const lampPoint = (x: number, t: number, out = 0): Point =>
      P(x, mix(0.624, 0.744, t) + (x - 0.51) * 0.07, mix(2.021, 1.964, t) + out)
    const topInner = lampPoint(0.5, 1),
      topOuter = lampPoint(0.903, 1)
    const bottomInner = lampPoint(0.5, 0),
      bottomOuter = lampPoint(0.903, 0)
    const rearInner = P(0.516, 0.68, 1.68),
      rearOuter = P(0.918, 0.735, 1.68)
    body.quad(topInner, topOuter, rearOuter, rearInner, paint)
    body.triangle(bottomOuter, topOuter, rearOuter, trim, 0x3e3e48)
    body.triangle(rearInner, topInner, bottomInner, trim, 0x393941)
    body.quad(bottomInner, bottomOuter, topOuter, topInner, trim, 0x24252f)
    for (let k = 0; k < 2; k++) {
      const x = 0.526 + k * 0.186
      body.quad(
        lampPoint(x, 0.15, 0.003),
        lampPoint(x + 0.16, 0.15, 0.003),
        lampPoint(x + 0.16, 0.84, 0.003),
        lampPoint(x, 0.84, 0.003),
        lamp,
        k === 0 ? 0xffe9c4 : 0xfff6dc,
      )
      for (let m = 1; m < 3; m++) {
        const x0 = x + m * 0.05
        body.beam(lampPoint(x0, 0.17, 0.005), lampPoint(x0, 0.84, 0.005), 0.003, trim, 0xd6c6a8)
      }
    }
    const seam: Point[] = []
    for (const z of [0.79, 1.1, 1.34, 1.66, 1.94]) {
      const y = section(z)[1]
      seam.push(P(mix(0.64, 0.477, (z - 0.79) / 1.15), y - 0.005, z))
    }
    for (let k = 1; k < seam.length; k++) body.beam(seam[k - 1], seam[k], 0.009, trim, 0x7e7372)
    // Wiper blades rest along the windshield's dark lower ceramic band.
    body.beam(P(0.25, 0.858, 0.745), P(0.559, 0.87, 0.706), 0.016, trim, 0x32343e)
    body.beam(P(0.385, 0.866, 0.727), P(0.732, 0.85, 0.698), 0.015, trim, 0x32343e)
    // Short cowl louvers, inboard of the fenders.
    for (let v = 0; v < 4; v++) {
      const z = 0.846 + v * 0.039,
        y = section(z)[1]
      body.beam(P(0.318, y + 0.004, z), P(0.53, y + 0.001, z + 0.013), 0.012, trim, 0x575057)
    }
    // Door shut line, front indicator and tail lamps.
    body.beam(skin(0.783, 0.626), skin(0.396, 0.717), 0.011, trim, 0x615b60)
    body.beam(skin(0.396, 0.717), skin(0.355, -0.724), 0.009, trim, 0x615b60)
    body.box(P(0.72, 0.43, 2.267), [0.175, 0.04, 0.023], lamp, 0xff9851)
    body.box(P(0.669, 0.616, -2.27), [0.369, 0.115, 0.023], rear)
    for (let l = 0; l < 3; l++)
      body.box(P(0.661, 0.58 + l * 0.036, -2.286), [0.406, 0.011, 0.012], trim, 0x302c36)
    body.box(P(0.68, 0.89, -2.066), [0.066, 0.21, 0.21], trim, 0x31303a)
    body.box(P(0.959, 1.012, -2.106), [0.042, 0.083, 0.31], paint)
    body.box(P(0.67, 0.317, -2.267), [0.23, 0.065, 0.064], metal, 0xaea292)
    body.box(P(0.67, 0.319, -2.302), [0.17, 0.039, 0.012], trim, 0x24242b)
  }
  // Squared black splitters, a fine-ribbed intake and inset number plate.
  body.box([0, 0.254, 2.182], [1.829, 0.061, 0.234], trim, 0x302f37)
  body.box([0, 0.387, 2.264], [1.2, 0.137, 0.023], trim, 0x23232b)
  for (let j = 0; j < 4; j++)
    body.box([0, 0.34 + j * 0.029, 2.279], [1.16, 0.009, 0.012], metal, 0x646067)
  body.box([0, 0.474, 2.267], [1.57, 0.024, 0.018], paint)
  body.box([0, 0.399, -2.262], [1.78, 0.085, 0.075], trim, 0x332f38)
  body.box([0, 0.623, -2.267], [0.448, 0.134, 0.018], trim, 0x302e37)
  body.box([0, 0.623, -2.278], [0.27, 0.081, 0.012], metal, 0xa9a198)
  body.box([0, 0.997, -2.071], [1.926, 0.069, 0.323], paint)
  body.box([0, 0.965, -2.091], [1.912, 0.021, 0.29], trim, 0x413d45)
  // Side-to-side painted nose crest.
  body.quad(
    [-0.032, 0.636, 1.8],
    [0.032, 0.636, 1.8],
    [0.026, 0.657, 1.72],
    [-0.026, 0.657, 1.72],
    metal,
    0xdcae67,
  )
}

/** One shared wheel prototype, mirrored across the car and independently animated. */
function wheel() {
  if (wheelPrototype) return wheelPrototype.clone()
  const data = new Bodywork(),
    rubber = surface(0.04, 0.79, 0.22),
    alloy = surface(0.74, 0.34, 1.09)
  const polar = (x: number, r: number, a: number): Point => [x, Math.sin(a) * r, Math.cos(a) * r]
  const ring = (x1: number, r1: number, x2: number, r2: number, m: THREE.Material, color: number) => {
    for (let j = 0; j < 32; j++) {
      const a = (j * Math.PI) / 16,
        b = ((j + 1) * Math.PI) / 16
      data.quad(polar(x1, r1, a), polar(x1, r1, b), polar(x2, r2, b), polar(x2, r2, a), m, color)
    }
  }
  ring(-0.131, 0.225, -0.138, 0.315, rubber, 0x2b2b33)
  ring(-0.138, 0.315, -0.095, WHEEL_RADIUS, rubber, 0x302f37)
  ring(-0.095, WHEEL_RADIUS, 0.086, WHEEL_RADIUS, rubber, 0x272831)
  ring(0.086, WHEEL_RADIUS, 0.138, 0.314, rubber, 0x37363d)
  ring(0.138, 0.314, 0.143, 0.24, rubber, 0x292932)
  ring(0.145, 0.286, 0.146, 0.284, rubber, 0x59545a)
  ring(0.144, 0.24, 0.15, 0.23, alloy, 0xcfc3a8)
  ring(0.146, 0.246, 0.148, 0.24, alloy, 0xe5dbcb)
  ring(0.15, 0.23, 0.127, 0.209, alloy, 0xaaa49e)
  ring(0.127, 0.209, 0.055, 0.196, alloy, 0x575861)
  ring(0.052, 0.196, 0.055, 0.006, alloy, 0x706e76)
  // Five split spokes leave small triangular apertures, exposing the brake disc.
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5
    for (const edge of [-1, 1]) {
      data.quad(
        polar(0.153, 0.066, a),
        polar(0.143, 0.197, a + edge * 0.11),
        polar(0.133, 0.214, a + edge * 0.37),
        polar(0.152, 0.068, a + edge * 0.37),
        alloy,
        0xe4dbca,
      )
    }
    data.quad(
      polar(0.119, 0.068, a - 0.31),
      polar(0.153, 0.068, a - 0.31),
      polar(0.139, 0.214, a - 0.38),
      polar(0.118, 0.214, a - 0.38),
      alloy,
      0x87868d,
    )
  }
  ring(0.154, 0.071, 0.17, 0.052, alloy, 0xaea493)
  ring(0.17, 0.052, 0.17, 0.034, alloy, 0x45464c)
  ring(0.17, 0.034, 0.17, 0.001, alloy, 0xcaa775)
  wheelPrototype = data.build()
  return wheelPrototype.clone()
}

export class RaceCar {
  readonly root = new THREE.Group()
  private readonly body = new THREE.Group()
  private readonly wheels: { steer: THREE.Group; spin: THREE.Group; front: boolean; side:number; kit:THREE.Group|null }[] = []
  private readonly exhaust = new THREE.Group()
  private shell?:THREE.Group
  private model:CarModel='gt'
  private readonly surfaces:Surfaces
  private readonly paint = surface(0.3, 0.34, 0.68)
  private readonly brakeLight = new THREE.MeshStandardMaterial({
    color: 0xa92228,
    emissive: 0xff251b,
    emissiveIntensity: 0.58,
    roughness: 0.3,
    side: THREE.DoubleSide,
  })
  private throttlePhase = 0

  constructor(color: THREE.ColorRepresentation) {
    this.setColor(color)
    this.root.add(groundShadow(), this.body)
    const trim = surface(0.1, 0.63, 0.3),
      metal = surface(0.7, 0.31, 0.91),
      glass = surface(0.34, 0.16, 0.87)
    glass.map = reflectedHorizon()
    const lamps = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    this.surfaces={paint:this.paint,trim,metal,glass,lamps,brake:this.brakeLight}
    for (const side of [-1, 1])
      for (const axle of AXLES) {
        const steer = new THREE.Group(),
          spin = wheel()
        steer.position.set(side * 0.886, WHEEL_RADIUS, axle)
        if (side < 0) spin.rotation.y = Math.PI
        steer.add(spin)
        this.wheels.push({ steer, spin, front: axle > 0,side,kit:null })
        this.root.add(steer)
      }
    const glow = new THREE.MeshBasicMaterial({
      color: 0x50ceff,
      transparent: true,
      opacity: 0.71,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
    const core = new THREE.MeshBasicMaterial({ color: 0xfcfaf1, toneMapped: false })
    for (const side of [-1, 1]) {
      for (const [r, l, mat] of [
        [0.105, 0.82, glow],
        [0.063, 0.42, core],
      ] as const) {
        const plume = new THREE.Mesh(new THREE.ConeGeometry(r, l, 7), mat)
        plume.rotation.x = -Math.PI / 2
        plume.position.set(side * 0.67, 0.321, -l * 0.49)
        this.exhaust.add(plume)
      }
    }
    this.exhaust.position.z = -2.29
    this.exhaust.visible = false
    this.body.add(this.exhaust)
    this.setModel('gt')
  }

  get modelId(){return this.model}
  get framingHeight(){return dimensions[this.model].focus}
  get hoodEye(){return dimensions[this.model].eye}

  setModel(id:CarModel) {
    if(this.shell&&this.model===id)return
    const next=new Bodywork(),m=this.surfaces
    if(id==='gt'){
      buildHull(next,m.paint,m.trim)
      buildCabin(next,m.paint,m.trim,m.metal,m.glass)
      buildDetails(next,m.paint,m.trim,m.metal,m.lamps,m.brake)
    }else buildGarageModel(id,next,m)
    const shell=next.build(),detail=wheelDetail(id,m)
    if(id!=='gt'){
      // Each greenhouse maps the same dusk horizon over its own height range.
      const pane=shell.children.find((obj):obj is THREE.Mesh=>obj instanceof THREE.Mesh&&obj.material===m.glass)
      if(pane){
        const geo=pane.geometry,position=geo.getAttribute('position'),uv=geo.getAttribute('uv')
        geo.computeBoundingBox()
        const bounds=geo.boundingBox!
        const height=Math.max(.01,bounds.max.y-bounds.min.y)
        for(let i=0;i<position.count;i++)uv.setY(i,(position.getY(i)-bounds.min.y)/height)
      }
    }
    const oldGeometry=new Set<THREE.BufferGeometry>()
    const retire=(group:THREE.Group)=>{
      group.traverse(obj=>{if(obj instanceof THREE.Mesh)oldGeometry.add(obj.geometry)})
      group.removeFromParent()
    }
    if(this.shell)retire(this.shell)
    this.body.add(shell);this.shell=shell;this.model=id
    const spec=dimensions[id]
    for(const w of this.wheels){
      if(w.kit)retire(w.kit)
      w.kit=detail?.clone()??null
      if(w.kit)w.spin.add(w.kit)
      const i=w.front?1:0,radius=spec.radius[i]
      w.steer.position.set(w.side*spec.x,radius,spec.axles[i])
      w.spin.scale.set(spec.width[i],radius/WHEEL_RADIUS,radius/WHEEL_RADIUS)
    }
    this.exhaust.position.y=spec.exhaustY-.321
    oldGeometry.forEach(geometry=>geometry.dispose())
  }

  setColor(color: THREE.ColorRepresentation) {
    this.paint.color.set(color)
    this.paint.emissive.copy(this.paint.color)
    this.paint.emissiveIntensity = 0.105
  }

  update(
    dt: number,
    speed: number,
    steer: number,
    brake: boolean,
    nitro: boolean,
    acceleration: number,
    drift: number,
  ) {
    const damping = 1 - Math.exp(-dt * 9)
    const turn = THREE.MathUtils.clamp(steer, -1, 1)
    for (const w of this.wheels) {
      // Pre-multiplying the common X rotation keeps both mirrored wheels rolling forward.
      w.spin.rotation.x += (speed * dt) / dimensions[this.model].radius[w.front?1:0]
      if (w.front) w.steer.rotation.y = mix(w.steer.rotation.y, -turn * 0.38, damping)
    }
    const lean = Math.min(Math.abs(speed) / 29, 1)
    this.body.rotation.x = mix(
      this.body.rotation.x,
      THREE.MathUtils.clamp(-acceleration * 0.0026, -0.042, 0.053),
      damping,
    )
    this.body.rotation.z = mix(
      this.body.rotation.z,
      -turn * (0.035 + 0.019 * Math.abs(drift)) * lean,
      damping,
    )
    this.brakeLight.emissiveIntensity = brake ? 3.15 : 0.55
    this.throttlePhase += dt * 32
    this.exhaust.visible = nitro
    this.exhaust.scale.z =
      0.84 + 0.26 * Math.sin(this.throttlePhase) + 0.11 * Math.cos(this.throttlePhase * 2.93)
  }
}
