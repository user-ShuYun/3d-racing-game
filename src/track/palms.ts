import * as THREE from 'three'
import { seeded } from './textures'

function palmGeometry(seed: number) {
  const random = seeded(seed),
    pos: number[] = [],
    colors: number[] = []
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) => {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z)
      colors.push(color.r, color.g, color.b)
    }
  }
  const lean = 0.45 + random() * 1.0
  const trunk = (t: number, r: number, a: number) =>
    v(lean * t * t + r * Math.cos(a), 9.8 * t, r * Math.sin(a) + 0.3 * t * t)
  const rings = 22,
    sides = 8
  for (let i = 0; i < rings; i++) {
    const t = i / rings,
      t2 = (i + 1) / rings
    const r = 0.16 + 0.19 * (1 - t) ** 2 + (i === 0 ? 0.11 : 0)
    const r2 = 0.16 + 0.19 * (1 - t2) ** 2
    for (let n = 0; n < sides; n++) {
      const a = (n / sides) * Math.PI * 2,
        b = ((n + 1) / sides) * Math.PI * 2
      const low = trunk(t, r, a),
        lowR = trunk(t, r, b)
      const ridge = trunk(t2 - 0.014, r2 + 0.027, a),
        ridgeR = trunk(t2 - 0.014, r2 + 0.027, b)
      const high = trunk(t2, r2, a),
        highR = trunk(t2, r2, b)
      const co = new THREE.Color('#7f675a').multiplyScalar(
        0.71 + random() * 0.23 + (1 + Math.cos(a - 0.8)) * 0.06,
      )
      tri(low, ridge, ridgeR, co)
      tri(low, ridgeR, lowR, co)
      co.multiplyScalar(0.72)
      tri(ridge, high, highR, co)
      tri(ridge, highR, ridgeR, co)
    }
  }
  const leafBase = v(lean, 9.75, 0.3)
  for (let f = 0; f < 17; f++) {
    const ang = f * 2.4 + random() * 0.2,
      outer = f < 11
    const dir = v(Math.cos(ang), 0, Math.sin(ang)),
      perp = v(-dir.z, 0, dir.x)
    const length = (outer ? 4.1 : 3.1) + random() * 0.9
    const lift = outer ? 1.5 + random() * 0.8 : 2.8 + random() * 0.65
    const drop = outer ? 2.7 + random() * 1.6 : 1.2 + random() * 0.7
    const spine = (t: number) =>
      leafBase
        .clone()
        .addScaledVector(dir, length * t)
        .add(v(0, lift * Math.sin(t * 1.8) - drop * t * t, 0))
        .addScaledVector(perp, 0.24 * t * t)
    const leafColor = new THREE.Color(outer ? '#355c51' : '#4f7863').multiplyScalar(
      0.72 + random() * 0.43,
    )
    for (let n = 0; n < 14; n++) {
      const t = n / 14,
        t2 = (n + 1) / 14
      const p = spine(t),
        q = spine(t2)
      const width = 0.055 * (1 - t) + 0.014
      tri(p.clone().addScaledVector(perp, width), p.clone().addScaledVector(perp, -width), q, leafColor)
      if (n < 1) continue
      const span = (0.38 + 0.64 * Math.sin(t * Math.PI)) * (1 - 0.36 * t) * (outer ? 1 : 0.81)
      for (const side of [-1, 1]) {
        const tip = p
          .clone()
          .addScaledVector(dir, 0.39 + 0.38 * t)
          .addScaledVector(perp, side * span * (0.84 + 0.2 * random()))
        tip.y -= 0.43 + 0.33 * Math.sin(t * 2.6)
        const mid = p
          .clone()
          .lerp(tip, 0.53)
          .add(v(0, 0.12, 0))
        const c = leafColor.clone().multiplyScalar(0.85 + 0.2 * random())
        tri(p, mid, q, c)
        tri(mid, tip, q, c.multiplyScalar(0.78))
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export type PalmPlacement = { at: THREE.Vector3; angle: number; scale: number }

export function plantPalms(scene: THREE.Scene, placements: PalmPlacement[]) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 1,
  })
  const obj = new THREE.Object3D()
  for (let i = 0; i < 3; i++) {
    const group = placements.filter((_, index) => index % 3 === i)
    const mesh = new THREE.InstancedMesh(palmGeometry(584 + i * 123), material, group.length)
    group.forEach((p, index) => {
      obj.position.copy(p.at)
      obj.rotation.y = p.angle
      obj.scale.setScalar(p.scale)
      obj.updateMatrix()
      mesh.setMatrixAt(index, obj.matrix)
    })
    mesh.castShadow = true
    mesh.receiveShadow = true
    scene.add(mesh)
  }
}
