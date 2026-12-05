import * as THREE from 'three'
import { addAtmosphere } from './atmosphere'
import { plantPalms, type PalmPlacement } from './palms'
import { asphaltTexture, checkerTexture, curbTexture, seeded, signTexture } from './textures'

export type { TrackSample } from './TrackPath'
import { TrackPath } from './TrackPath'
import { TRACKS, type TrackDefinition } from './tracks'
import { SceneryBoxes } from './SceneryBoxes'
import { buildRoadFurniture, buildThemeWorld, addThemeSky } from './world'

const up = new THREE.Vector3(0, 1, 0)

export class CoastTrack extends TrackPath {
  private readonly animateSky: (time: number) => void
  private readonly owned: THREE.Object3D[]
  private readonly installedFog: THREE.Scene['fog']
  private readonly installedBackground: THREE.Scene['background']
  private readonly oldFog: THREE.Scene['fog']
  private readonly oldBackground: THREE.Scene['background']
  private disposed = false

  constructor(
    private readonly scene: THREE.Scene,
    definition: TrackDefinition = TRACKS[0],
  ) {
    super(definition)
    const before = new Set(scene.children)
    this.oldFog = scene.fog
    this.oldBackground = scene.background
    this.animateSky = definition.id === 'coast' ? addAtmosphere(scene) : addThemeSky(scene, this)
    if (definition.id === 'coast') this.buildGround(scene)
    this.buildRoad(scene)
    this.buildScenery(scene)
    if (definition.id !== 'coast') buildThemeWorld(scene, this)
    buildRoadFurniture(scene, this)
    this.owned = scene.children.filter((o) => !before.has(o))
    this.installedFog = scene.fog
    this.installedBackground = scene.background
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    const geometries = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.Material>(),
      textures = new Set<THREE.Texture>()
    for (const root of this.owned) {
      root.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.LineSegments) {
          geometries.add(node.geometry)
          for (const mat of Array.isArray(node.material) ? node.material : [node.material]) materials.add(mat)
          if (node instanceof THREE.InstancedMesh) node.dispose()
        }
        if (node instanceof THREE.DirectionalLight) node.dispose()
      })
      root.removeFromParent()
    }
    for (const mat of materials) {
      for (const value of Object.values(mat)) if (value instanceof THREE.Texture) textures.add(value)
      if (mat instanceof THREE.ShaderMaterial)
        for (const u of Object.values(mat.uniforms)) if (u.value instanceof THREE.Texture) textures.add(u.value)
      mat.dispose()
    }
    for (const geo of geometries) geo.dispose()
    for (const tex of textures) tex.dispose()
    if (this.scene.fog === this.installedFog) this.scene.fog = this.oldFog
    if (this.scene.background === this.installedBackground) this.scene.background = this.oldBackground
  }

  update(time: number) {
    this.animateSky(time)
  }

  ribbon(
    scene: THREE.Scene,
    start: number,
    end: number,
    segments: number,
    left: number | ((s: number) => number),
    right: number | ((s: number) => number),
    leftY: (s: number) => number,
    rightY: (s: number) => number,
    material: THREE.Material,
    across = 1,
    repeatLength = 14,
    shortcut = false,
    seabed = false,
  ) {
    const pos: number[] = [],
      uv: number[] = [],
      index: number[] = []
    for (let i = 0; i <= segments; i++) {
      const s = THREE.MathUtils.lerp(start, end, i / segments)
      const a = this.sample(s, typeof left === 'function' ? left(s) : left, shortcut).position
      const b = this.sample(s, typeof right === 'function' ? right(s) : right, shortcut).position
      a.y += leftY(s)
      b.y += rightY(s)
      if (seabed && this.definition.bridge) {
        const [start, end] = this.definition.bridge,
          inside = Math.min(s - start * this.length, end * this.length - s)
        const drop = THREE.MathUtils.smoothstep(inside, -5, 13)
        a.y = THREE.MathUtils.lerp(a.y, -3.6, drop)
        b.y = THREE.MathUtils.lerp(b.y, -3.6, drop)
      }
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z)
      uv.push(0, (s - start) / repeatLength, across, (s - start) / repeatLength)
      if (i < segments) {
        const n = 2 * i
        index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2)
      }
    }
    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geom.setIndex(index)
    geom.computeVertexNormals()
    const obj = new THREE.Mesh(geom, material)
    obj.receiveShadow = true
    scene.add(obj)
  }

  private shore(s: number) {
    const angle = (s / this.length) * Math.PI * 2
    return 16 + 3 * Math.sin(3 * angle + 0.4) + 1.8 * Math.cos(8 * angle)
  }

  private buildGround(scene: THREE.Scene) {
    const flat = () => -0.17
    const sand = new THREE.MeshStandardMaterial({ color: 0xbda78e, roughness: 1 })
    const earth = new THREE.MeshStandardMaterial({ color: 0xa18976, roughness: 1 })
    const cliff = new THREE.MeshStandardMaterial({ color: 0xa18373, roughness: 1, flatShading: true })
    const inland = new THREE.MeshStandardMaterial({ color: 0x9b9c82, roughness: 1 })
    this.ribbon(
      scene,
      0,
      this.length,
      420,
      (s) => -this.shore(s),
      -this.halfWidth,
      () => -0.31,
      flat,
      sand,
      1,
      14,
      false,
      true,
    )
    this.ribbon(
      scene,
      0,
      this.length,
      330,
      (s) => -this.shore(s) - 3.4,
      (s) => -this.shore(s),
      (s) => -this.sample(s).position.y - 2.9,
      () => -0.31,
      cliff,
      1,
      14,
      false,
      true,
    )
    this.ribbon(
      scene,
      0,
      this.length,
      420,
      this.halfWidth,
      this.halfWidth + 4,
      flat,
      () => -0.26,
      earth,
      1,
      14,
      false,
      true,
    )
    this.ribbon(
      scene,
      0,
      this.length,
      420,
      this.halfWidth + 4,
      28,
      () => -0.26,
      (s) => -this.sample(s).position.y - 1.48,
      inland,
      1,
      14,
      false,
      true,
    )

    const outline = new THREE.Shape()
    for (let i = 0; i < 220; i++) {
      const p = this.sample((i * this.length) / 220, this.isBridge((i * this.length) / 220) ? 70 : 19).position
      if (i === 0) outline.moveTo(p.x, -p.z)
      else outline.lineTo(p.x, -p.z)
    }
    outline.closePath()
    const land = new THREE.Mesh(new THREE.ShapeGeometry(outline), inland)
    land.rotation.x = -Math.PI / 2
    land.position.y = -1.5
    land.receiveShadow = true
    scene.add(land)
  }

  private buildRoad(scene: THREE.Scene) {
    const w = this.halfWidth,
      def = this.definition
    const road = new THREE.MeshStandardMaterial({
      map: asphaltTexture(),
      color: def.id === 'city' ? 0x9695b1 : def.id === 'glacier' ? 0xcad6df : 0xffffff,
      roughness: def.id === 'city' ? 0.4 : 0.85,
      metalness: def.id === 'city' ? 0.23 : 0.035,
    })
    const curb = new THREE.MeshStandardMaterial({ map: curbTexture(), roughness: 0.9 })
    const paint = new THREE.MeshStandardMaterial({
      color: def.id === 'glacier' ? 0xffc36c : 0xf1e5d3,
      roughness: 1,
    })
    const shoulder = new THREE.MeshStandardMaterial({
      color: def.id === 'glacier' ? 0x98b7c9 : def.id === 'city' ? 0x42435b : 0xa19486,
      roughness: 0.92,
    })
    const surface = (start: number, end: number, short: boolean) => {
      const n = Math.ceil((end - start) / 1.5),
        width = (s: number) => this.roadAt(s, short).halfWidth,
        outer = (s: number) => this.roadAt(s, short).outerWidth
      const lift = short ? 0.024 : 0
      this.ribbon(
        scene,
        start,
        end,
        n,
        (s) => -width(s),
        width,
        () => lift,
        () => lift,
        road,
        1,
        14,
        short,
      )
      for (const side of [-1, 1]) {
        const edge = (s: number) => side * width(s),
          far = (s: number) => side * outer(s)
        this.ribbon(
          scene,
          start,
          end,
          n,
          (s) => Math.min(edge(s), far(s)),
          (s) => Math.max(edge(s), far(s)),
          () => lift - 0.016,
          () => lift - 0.016,
          shoulder,
          1,
          9,
          short,
        )
        const a = (s: number) => edge(s) - side * 0.4,
          b = (s: number) => edge(s) + side * 0.11
        this.ribbon(
          scene,
          start,
          end,
          n,
          (s) => Math.min(a(s), b(s)),
          (s) => Math.max(a(s), b(s)),
          () => lift + 0.026,
          () => lift + 0.026,
          curb,
          1,
          4.3,
          short,
        )
        this.ribbon(
          scene,
          start,
          end,
          n,
          (s) => side * (width(s) - 0.65) - 0.055,
          (s) => side * (width(s) - 0.65) + 0.055,
          () => lift + 0.033,
          () => lift + 0.033,
          paint,
          1,
          8,
          short,
        )
      }
    }
    surface(0, this.length, false)
    if (this.fork) surface(this.fork.start, this.fork.end, true)
    const checker = new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.94 })
    this.ribbon(
      scene,
      -0.62,
      0.62,
      2,
      -w + 0.9,
      w - 0.9,
      () => 0.034,
      () => 0.034,
      checker,
      12,
      0.62 * 2,
    )
  }

  private buildScenery(scene: THREE.Scene) {
    const boxes = new SceneryBoxes(),
      rand = seeded(19040)
    const at = (s: number, o: number, h = 0) => {
      const p = this.sample(s, o).position
      p.y += h
      return p
    }
    const yaw = (s: number) => {
      const v = this.sample(s).tangent
      return Math.atan2(v.x, v.z)
    }
    const w = this.halfWidth
    const paintSegments: THREE.Matrix4[] = []
    const pen = new THREE.Object3D()
    const roadBasis = new THREE.Matrix4()
    const paint = (s: number, o: number, x: number, z: number) => {
      const surface = this.sample(s, o)
      pen.position.copy(surface.position).addScaledVector(surface.normal, 0.024)
      pen.quaternion.setFromRotationMatrix(
        roadBasis.makeBasis(surface.right.negate(), surface.normal, surface.tangent),
      )
      pen.scale.set(x, 0.016, z)
      pen.updateMatrix()
      paintSegments.push(pen.matrix.clone())
    }
    for (let s = 8; s < this.length - 55; s += 14) paint(s, 0, 0.12, 4)
    for (let row = 0; row < 6; row++)
      for (const side of [-1, 1]) {
        const s = -4 - row * 7 + (side === 1 ? -3.2 : 0),
          o = side * 2.75
        paint(s, o, 2.55, 0.14)
        paint(s - 0.48, o - 1.2, 0.13, 1)
        paint(s - 0.48, o + 1.2, 0.13, 1)
      }
    const markings = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xe6dbbf, roughness: 1 }),
      paintSegments.length,
    )
    paintSegments.forEach((m, i) => markings.setMatrixAt(i, m))
    scene.add(markings)
    // The gantry spans the timing line; its two printed faces read in both cameras.
    for (const o of [-w - 1.35, w + 1.35]) {
      boxes.box(at(0, o, 3.9), 0.4, 8.1, 0.58, '#59545f')
      boxes.box(at(0, o, 0.35), 0.9, 0.72, 1.05, '#aeaaa2')
      boxes.box(at(0, o, 4.8), 0.5, 0.14, 0.66, '#ff7844')
    }
    boxes.box(at(0, 0, 8.05), 2 * w + 3.1, 1.52, 0.67, '#44434f')
    const sign = new THREE.MeshBasicMaterial({
      map: signTexture(
        this.definition.id === 'coast' ? 'SUNSET CIRCUIT' : this.definition.english,
        'A P E X L I N E   /   G R A N D   P R I X',
      ),
    })
    const signGeo = new THREE.PlaneGeometry(12.0, 1.47)
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(signGeo, sign)
      panel.position.copy(at(side * 0.35, 0, 8.06))
      panel.rotation.y = side === 1 ? 0 : Math.PI
      scene.add(panel)
    }
    for (let n = 0; n < 5; n++) {
      boxes.box(at(0, (n - 2) * 0.47, 7.05), 0.35, 0.36, 0.37, '#302e38')
      boxes.box(at(-0.2, (n - 2) * 0.47, 7.05), 0.21, 0.21, 0.02, '#aa5147')
    }

    if (this.definition.id !== 'coast') {
      boxes.finish(scene)
      return
    }
    const palms: PalmPlacement[] = []
    const palm = (s: number, o: number, scale: number) => {
      if (this.isBridge(s)) return
      const p = at(s, o, -0.32)
      if (o > 12.1) p.y -= THREE.MathUtils.clamp((o - 12.1) / 16, 0, 1) * (p.y + 1.5)
      palms.push({ at: p, scale, angle: rand() * Math.PI * 2 })
    }
    for (const [s, o, scale] of [
      [-12, -12.1, 0.93],
      [-37, -15.1, 0.56],
      [-54, -11.7, 0.79],
      [-85, -13.5, 0.91],
      [-24, 12.4, 1.12],
      [-63, 15.5, 1.19],
      [-104, 11.9, 0.87],
      [15, -13, 0.92],
      [41, -13, 1.11],
    ])
      palm(s, o, scale)
    for (let s = 70; s < this.length - 112; s += 11 + rand() * 28) {
      palm(s, -(w + 2.8 + rand() * 3.6), 0.68 + rand() * 0.42)
      if (rand() > 0.46) palm(s + 4 + rand() * 4, -(w + 3.7 + rand() * 3), 0.54 + rand() * 0.43)
      if (rand() > 0.34) palm(s, 12 + rand() * 7, 0.72 + rand() * 0.47)
    }
    plantPalms(scene, palms)

    // Low-profile streetlights leave the ocean horizon open on the beach side.
    for (let s = 30; s < this.length - 4; s += 48) {
      if (this.isBridge(s)) continue
      const o = w + 2.0,
        a = at(s, o, 0),
        b = at(s, o, 6.2),
        c = at(s, o - 1.9, 6.65)
      boxes.beam(a, b, 0.135, 0.135, '#555564')
      boxes.beam(b, c, 0.12, 0.13, '#6a6571')
      boxes.box(c, 0.78, 0.15, 0.37, '#514d58', yaw(s))
      boxes.box(at(s, o - 1.9, 6.56), 0.63, 0.035, 0.25, '#ffddb0', yaw(s))
    }
    for (const s of [53, 77, 344, 368, 540]) {
      if (this.isBridge(s)) continue
      // Each row includes a continuous bench and a scattering of spectators.
      for (let row = 0; row < 4; row++) {
        const o = 12.5 + row * 1.2,
          h = 0.3 + row * 0.61
        boxes.box(at(s, o, h - 0.16), 1.2, 0.39, 18, '#b5a7a3', yaw(s))
        boxes.box(at(s, o + 0.28, h + 0.15), 0.5, 0.26, 18, row % 2 ? '#b9746b' : '#c6aaa1', yaw(s))
        const clothing = ['#625467', '#eea26f', '#d4c1a1', '#627d87', '#bd6e77']
        for (let j = 0; j < 19; j++) {
          if (rand() < 0.39) continue
          const ds = s - 8.4 + j * 0.9,
            k = o + 0.32
          boxes.box(at(ds, k, h + 0.66), 0.37, 0.64, 0.41, clothing[Math.floor(rand() * clothing.length)], yaw(ds))
          boxes.box(at(ds, k, h + 1.07), 0.245, 0.25, 0.23, '#bc927b', yaw(ds))
        }
      }
      for (const dz of [-8.5, 8.5]) boxes.box(at(s + dz, 17.1, 2.4), 0.2, 5.4, 0.2, '#786977', yaw(s))
      boxes.box(at(s, 14.8, 5.14), 6.5, 0.19, 20, '#cf928a', yaw(s), -0.06)
    }

    // Geometric beach hotels run along the inland straight; alternating balconies
    // break their facades into rows of warm light, painted stucco and glass.
    for (const [s, o, h, width] of [
      [133, 25, 14, 15],
      [166, 31, 19, 19],
      [209, 32, 10, 13],
      [602, 28, 16, 12],
      [643, 30, 23, 13],
    ]) {
      if (this.isBridge(s)) continue
      const base = at(s, o)
      base.y = -1.2
      const frame = this.sample(s)
      const place = (side: number, height: number, dz = 0) =>
        base
          .clone()
          .addScaledVector(frame.right, side)
          .addScaledVector(frame.tangent, dz)
          .addScaledVector(up, height)
      boxes.box(place(0, h / 2), 9, h, width, '#ceaa9f', yaw(s))
      boxes.box(place(0.4, h + 0.35), 8.6, 0.72, width + 1, '#e0bba9', yaw(s))
      for (let level = 2; level < h - 1; level += 2.7) {
        boxes.box(place(-4.54, level), 0.12, 1.45, width - 0.9, '#706c7c', yaw(s))
        boxes.box(place(-4.92, level - 0.73), 1.28, 0.23, width + 0.7, '#c7b9ae', yaw(s))
        for (let dz = -width / 2 + 1.8; dz < width / 2; dz += 3.1)
          boxes.box(place(-4.64, level, dz), 0.13, 1.48, 0.15, '#cda899', yaw(s))
      }
    }
    boxes.finish(scene)
  }
}
