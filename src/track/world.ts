import * as THREE from 'three'
import type { CoastTrack } from './CoastTrack'
import { SceneryBoxes } from './SceneryBoxes'
import { seeded } from './textures'
export { addThemeSky, buildThemeWorld } from './themeWorld'

const up = new THREE.Vector3(0, 1, 0)
function panelMap(label: string) {
  const c = document.createElement('canvas')
  c.width = 192
  c.height = 112
  const ctx = c.getContext('2d')!,
    arrow = label === '<' || label === '>'
  ctx.fillStyle = arrow ? '#ffd664' : label === 'CUT' ? '#65f7db' : '#f5f0df'
  ctx.fillRect(0, 0, 192, 112)
  ctx.fillStyle = '#222635'
  ctx.fillRect(5, 5, 182, 102)
  if (arrow || label === 'CUT') {
    ctx.fillStyle = arrow ? '#ffd664' : '#65f7db'
    if (arrow) {
      ctx.save()
      if (label === '<') {
        ctx.translate(192, 0)
        ctx.scale(-1, 1)
      }
      for (const x of [20, 86]) {
        ctx.beginPath()
        ctx.moveTo(x, 13)
        ctx.lineTo(x + 27, 13)
        ctx.lineTo(x + 68, 56)
        ctx.lineTo(x + 27, 99)
        ctx.lineTo(x, 99)
        ctx.lineTo(x + 39, 56)
        ctx.fill()
      }
      ctx.restore()
    } else {
      ctx.font = '900 66px Arial'
      ctx.textAlign = 'center'
      ctx.fillText('CUT', 96, 82)
    }
  } else {
    ctx.fillStyle = '#fff2ce'
    ctx.font = 'italic 900 76px Arial'
    ctx.textAlign = 'center'
    ctx.fillText(label, 94, 84)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function stripMap(kind: 'boost' | 'ramp' | 'ice') {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!,
    random = seeded(469)
  if (kind === 'ice') {
    ctx.fillStyle = '#97c5d1'
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 105; i++) {
      const x = random() * 256,
        y = random() * 256,
        span = 12 + random() * 68
      ctx.strokeStyle = i % 3 ? 'rgba(227,251,255,.56)' : 'rgba(73,144,175,.36)'
      ctx.lineWidth = 0.45 + random()
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + span * 0.44, y - span * 0.22)
      ctx.lineTo(x + span * 0.63, y - span * 0.17)
      ctx.lineTo(x + span, y - span * 0.48)
      ctx.stroke()
    }
  } else {
    ctx.fillStyle = kind === 'boost' ? '#04655f' : '#364655'
    ctx.fillRect(0, 0, 256, 256)
    ctx.fillStyle = kind === 'boost' ? '#55ffe0' : '#ffb54e'
    for (const y of [0, 94, 188]) {
      ctx.beginPath()
      ctx.moveTo(0, y + 45)
      ctx.lineTo(128, y)
      ctx.lineTo(256, y + 45)
      ctx.lineTo(256, y + 65)
      ctx.lineTo(128, y + 23)
      ctx.lineTo(0, y + 65)
      ctx.fill()
    }
    ctx.fillRect(0, 0, 5, 256)
    ctx.fillRect(251, 0, 5, 256)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapT = tex.wrapS = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

export function buildRoadFurniture(scene: THREE.Scene, track: CoastTrack) {
  const boxes = new SceneryBoxes(),
    lights = new SceneryBoxes(),
    def = track.definition,
    L = track.length
  const at = (s: number, o: number, y = 0, short = false) => {
    const p = track.sample(s, o, short).position
    p.y += y
    return p
  }
  const yaw = (s: number, short = false) => {
    const d = track.sample(s, 0, short).tangent
    return Math.atan2(d.x, d.z)
  }
  // The rails are precisely on the physics boundary. Leave a real opening along
  // the common side of both roads while their carriageways overlap at a junction.
  const routes = [false, true].map((short) => {
    const points: { position: THREE.Vector3; width: number }[] = []
    if (track.fork)
      for (let s = track.fork.start; s <= track.fork.end; s += 2) {
        points.push({ position: at(s, 0, 0, short), width: track.roadAt(s, short).outerWidth })
      }
    return points
  })
  const rail = (start: number, end: number, short: boolean) => {
    const count = Math.ceil((end - start) / (short ? 6 : 4.5)),
      step = (end - start) / count
    for (let i = 0; i < count; i++) {
      const s = start + i * step,
        q = s + step,
        mid = (s + q) * 0.5
      for (const side of [-1, 1]) {
        const width = track.roadAt(s, short).outerWidth,
          next = track.roadAt(q, short).outerWidth
        if (track.fork && mid > track.fork.start - 8 && mid < track.fork.end + 8) {
          const edge = at(mid, side * track.roadAt(mid, short).outerWidth, 0, short)
          // The two routes use different metre scales. Test spatial overlap using
          // the actual opposing road, including its elevation, at both junctions.
          if (
            routes[short ? 0 : 1].some(
              ({ position, width }) =>
                Math.abs(position.y - edge.y) < 2 &&
                (edge.x - position.x) ** 2 + (edge.z - position.z) ** 2 < (width + (short ? 0.45 : -0.22)) ** 2,
            )
          )
            continue
        }
        const o = side * width,
          other = side * next
        boxes.beam(
          at(s, o, 0.48, short),
          at(q, other, 0.48, short),
          0.17,
          0.27,
          def.id === 'city' ? '#515875' : '#aaa7a7',
        )
        boxes.beam(
          at(s, o, 0.645, short),
          at(q, other, 0.645, short),
          0.18,
          0.07,
          def.id === 'city' ? '#7e8ea5' : '#d1c9c5',
        )
        boxes.box(at(s, o + side * 0.06, 0.25, short), 0.16, 0.82, 0.15, '#635d65', yaw(s, short))
        if (i % 3 === 0)
          lights.box(
            at(s, o - side * 0.11, 0.52, short),
            0.055,
            0.12,
            0.33,
            def.id === 'city' ? (side < 0 ? '#4dedee' : '#f16caa') : '#f5c583',
            yaw(s, short),
          )
      }
    }
  }
  rail(0, L, false)
  if (track.fork) rail(track.fork.start, track.fork.end, true)

  const panels = new Map<string, THREE.Matrix4[]>(),
    obj = new THREE.Object3D()
  const board = (s: number, side: number, label: string, height = 2.25) => {
    const o = side * (track.roadAt(s).outerWidth + 1.05),
      p = at(s, o, height)
    boxes.box(at(s, o, height / 2), 0.13, height, 0.13, '#675e68', yaw(s))
    obj.position.copy(p)
    obj.rotation.set(0, yaw(s) + Math.PI, 0)
    obj.scale.set(label === 'CUT' ? 3.4 : 2.2, 1.32, 1)
    obj.updateMatrix()
    if (!panels.has(label)) panels.set(label, [])
    panels.get(label)!.push(obj.matrix.clone())
  }
  const preds: { s: number; angle: number }[] = []
  for (let s = 0; s < L; s += 4) {
    const a = track.sample(s - 11).tangent,
      b = track.sample(s + 11).tangent
    const angle = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)
    if (Math.abs(angle) > 0.38) preds.push({ s, angle })
  }
  const corners: typeof preds = []
  for (const p of preds.sort((a, b) => Math.abs(b.angle) - Math.abs(a.angle))) {
    if (corners.some((c) => Math.abs(THREE.MathUtils.euclideanModulo(c.s - p.s + L / 2, L) - L / 2) < 62)) continue
    corners.push(p)
  }
  for (const { s, angle } of corners) {
    const outside = -Math.sign(angle)
    for (const d of [150, 100, 50]) board(s - d, outside, String(d), 1.8)
    for (const shift of [-8, 0, 8]) board(s + shift, outside, angle > 0 ? '>' : '<')
  }
  if (track.fork) {
    board(track.fork.start - 20, 1, 'CUT', 2.7)
    board(track.fork.start - 5, 1, 'CUT', 2.1)
  }
  for (const [label, poses] of panels) {
    const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(),
      new THREE.MeshBasicMaterial({ map: panelMap(label), side: THREE.DoubleSide }),
      poses.length,
    )
    poses.forEach((p, i) => mesh.setMatrixAt(i, p))
    scene.add(mesh)
  }
  const strip = (kind: 'boost' | 'ramp' | 'ice', a: number, b: number) => {
    const tex = stripMap(kind)
    const mat =
      kind === 'ice'
        ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.18 })
        : new THREE.MeshBasicMaterial({ map: tex })
    const w = (s: number) => track.roadAt(s).halfWidth - (kind === 'ice' ? 0.5 : 1.0)
    track.ribbon(
      scene,
      a,
      b,
      Math.ceil(b - a),
      (s) => -w(s),
      w,
      () => 0.052,
      () => 0.052,
      mat,
      kind === 'ice' ? 2.5 : 1,
      kind === 'ice' ? 12 : b - a,
    )
  }
  for (const t of def.boosts) strip('boost', t * L, t * L + 13)
  for (const t of def.ramps) strip('ramp', t * L - 15, t * L)
  for (const [a, b] of def.ice) strip('ice', a * L, b * L)
  if (def.bridge) {
    const start = def.bridge[0] * L,
      end = def.bridge[1] * L,
      coast = def.id === 'coast'
    const towers = coast ? [start + (end - start) * 0.25, start + (end - start) * 0.75] : []
    for (let s = start; s < end; s += 5) {
      const next = Math.min(end, s + 5),
        w = track.roadAt(s).outerWidth
      for (const side of [-1, 1])
        boxes.beam(
          at(s, side * w, -0.42),
          at(next, side * track.roadAt(next).outerWidth, -0.42),
          0.43,
          0.78,
          coast ? '#967b77' : '#53778b',
        )
      boxes.beam(at(s, -w, -0.61), at(s, w, -0.61), 0.24, 0.28, '#70818a')
      if (!coast && Math.floor((s - start) / 5) % 2 === 0) {
        for (const side of [-1, 1])
          boxes.beam(
            at(s, side * (w + 0.27), 2.5),
            at(next, side * (track.roadAt(next).outerWidth + 0.27), 0.46),
            0.16,
            0.16,
            '#7095a5',
          )
      }
      if (!coast)
        for (const side of [-1, 1]) {
          const top = at(s, side * (w + 0.27), 2.5)
          boxes.beam(at(s, side * (w + 0.27), 0.42), top, 0.16, 0.16, '#7095a5')
          boxes.beam(top, at(next, side * (track.roadAt(next).outerWidth + 0.27), 2.5), 0.19, 0.19, '#7898a7')
        }
      if (Math.floor((s - start) / 5) % 6 === 0)
        for (const side of [-1, 1]) {
          const cap = at(s, side * (w - 0.7), -0.65),
            foot = cap.clone()
          foot.y = coast ? -3 : -19
          boxes.beam(foot, cap, 0.92, 0.92, coast ? '#ac9992' : '#7994a1')
        }
    }
    for (const s of towers) {
      const w = track.roadAt(s).outerWidth + 1.48
      for (const side of [-1, 1]) {
        boxes.beam(at(s, side * w, -1), at(s, side * (w - 0.78), 20), 0.84, 0.9, '#b5624c')
        for (const dz of [-33, -25, -17, -9, 9, 17, 25, 33])
          boxes.beam(
            at(s, side * (w - 0.78), 18.8),
            at(s + dz, side * (track.roadAt(s + dz).outerWidth + 0.28), 0.25),
            0.105,
            0.105,
            '#e1c1ab',
          )
      }
      boxes.beam(at(s, -w + 0.78, 19.6), at(s, w - 0.78, 19.6), 0.85, 1.22, '#b66650')
      boxes.beam(at(s, -w + 0.6, 14.5), at(s, w - 0.6, 14.5), 0.48, 0.54, '#cf8972')
    }
  }
  boxes.finish(scene)
  lights.finish(scene, true)
}
