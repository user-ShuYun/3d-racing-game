import * as THREE from 'three'
import type { ModeContext } from '../contracts'
import type { VehicleState } from '../../physics/VehicleState'

export type ItemActor = 'missile' | 'mine' | 'oil' | 'emp' | 'lightning' | 'shield' | 'star' | 'lock'
export interface PickupBox {
  distance: number
  offset: number
  row: number
  cooldown: number
  position: THREE.Vector3
}
const colors = [0x57f1ed, 0x96e7ff, 0xee9bfb, 0x8ff9e6]
const bright = (color: THREE.ColorRepresentation) =>
  new THREE.MeshBasicMaterial({ color, toneMapped: false })
const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.Mesh(geo, mat)

function canvasTexture(draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function crateFace() {
  return canvasTexture((c) => {
    const g = c.createLinearGradient(0, 0, 105, 128)
    g.addColorStop(0, '#eaffff')
    g.addColorStop(0.05, '#3ad5dd')
    g.addColorStop(0.54, '#30468c')
    g.addColorStop(1, '#694eac')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
    c.strokeStyle = '#ddffff'
    c.lineWidth = 5
    c.strokeRect(3, 3, 122, 122)
    c.strokeStyle = '#8ce9e8'
    c.lineWidth = 2
    c.strokeRect(12, 12, 104, 104)
    for (let i = 0; i < 4; i++) {
      c.save()
      c.translate(64, 64)
      c.rotate((i * Math.PI) / 2)
      c.fillStyle = '#c9fafc'
      c.beginPath()
      c.moveTo(-48, -48)
      c.lineTo(-29, -48)
      c.lineTo(-48, -29)
      c.fill()
      c.restore()
    }
    c.shadowColor = '#5eefff'
    c.shadowBlur = 8
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#ffffff'
    c.font = 'italic 900 87px Arial'
    c.fillText('?', 62, 68)
    c.shadowBlur = 0
  })
}

function flatRing(inner: number, outer: number, mat: THREE.Material) {
  const ring = mesh(new THREE.RingGeometry(inner, outer, 48), mat)
  ring.rotation.x = -Math.PI / 2
  return ring
}
function additive(color: THREE.ColorRepresentation, opacity: number) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  })
}

function makeActor(kind: ItemActor) {
  const g = new THREE.Group()
  if (kind === 'missile') {
    const shell = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.71, 10), bright(0xf4c69a))
    shell.rotation.x = Math.PI / 2
    g.add(shell)
    const nose = mesh(new THREE.ConeGeometry(0.15, 0.41, 10), bright(0xff684a))
    nose.rotation.x = Math.PI / 2
    nose.position.z = 0.54
    g.add(nose)
    for (let i = 0; i < 3; i++) {
      const fin = mesh(new THREE.BoxGeometry(0.036, 0.27, 0.37), bright(0xff7953))
      const a = (i * 2 * Math.PI) / 3
      fin.rotation.z = a
      fin.position.set(-Math.sin(a) * 0.154, Math.cos(a) * 0.154, -0.27)
      g.add(fin)
    }
    for (const [radius, length, color] of [
      [0.12, 1.2, 0xff923c],
      [0.084, 0.82, 0xffffbd],
    ]) {
      const flame = mesh(new THREE.ConeGeometry(radius, length, 9), bright(color))
      flame.rotation.x = -Math.PI / 2
      flame.position.z = -0.34 - length / 2
      g.add(flame)
    }
  } else if (kind === 'mine') {
    const foot = mesh(new THREE.CylinderGeometry(0.51, 0.61, 0.145, 12), bright(0x494052))
    foot.position.y = 0.073
    g.add(foot)
    const dome = mesh(
      new THREE.SphereGeometry(0.43, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2),
      bright(0x704158),
    )
    dome.position.y = 0.13
    dome.scale.y = 0.69
    g.add(dome)
    const lamp = mesh(new THREE.SphereGeometry(0.105, 9, 6), bright(0xff7554))
    lamp.position.y = 0.46
    g.add(lamp)
    const rim = flatRing(0.46, 0.52, bright(0xff9661))
    rim.position.y = 0.16
    g.add(rim)
  } else if (kind === 'oil') {
    const oil = canvasTexture((c) => {
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI * 0.75,
          x = 64 + Math.cos(a) * (i % 3) * 8,
          y = 64 + Math.sin(a) * (i % 4) * 5
        c.fillStyle = i % 2 ? '#282437' : '#32283d'
        c.beginPath()
        c.ellipse(x, y, 31 + i * 1.1, 19 + i * 1.3, a, 0, Math.PI * 2)
        c.fill()
      }
      c.strokeStyle = 'rgba(121,117,179,.80)'
      c.lineWidth = 2.4
      c.beginPath()
      c.ellipse(59, 61, 27, 12, -0.48, 0.32, 2.1)
      c.stroke()
      c.strokeStyle = '#639797'
      c.lineWidth = 1.4
      c.beginPath()
      c.ellipse(67, 66, 26, 11, -0.47, 3.5, 5.7)
      c.stroke()
    })
    const slick = mesh(
      new THREE.PlaneGeometry(5.2, 6),
      new THREE.MeshBasicMaterial({
        map: oil,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    )
    slick.rotation.x = -Math.PI / 2
    slick.position.y = 0.055
    g.add(slick)
  } else if (kind === 'emp') {
    for (let i = 0; i < 3; i++) {
      const ring = flatRing(
        0.89 - i * 0.15,
        0.97 - i * 0.15,
        additive(i === 0 ? 0x72f9ff : 0xa9a1ff, 0.85 - i * 0.16),
      )
      ring.position.y = 0.19 + i * 0.22
      g.add(ring)
    }
  } else if (kind === 'lightning') {
    const positions = [
      [0, 0, 0],
      [-0.79, 2.3, 0.21],
      [0.78, 2.1, 0.06],
      [-0.19, 4.25, 0.19],
      [0.6, 4.11, -0.1],
      [0.25, 7.3, -0.3],
    ]
    const outer = additive(0x9c85ff, 0.7),
      core = bright(0xfff8c1)
    for (let i = 1; i < positions.length; i++) {
      const a = new THREE.Vector3(...positions[i - 1]),
        b = new THREE.Vector3(...positions[i])
      const delta = b.clone().sub(a)
      for (const [r, mat] of [
        [0.15, outer],
        [0.055, core],
      ] as const) {
        const bolt = mesh(new THREE.CylinderGeometry(r * 0.59, r, delta.length(), 5), mat)
        bolt.position.copy(a).lerp(b, 0.5)
        bolt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize())
        g.add(bolt)
      }
    }
    const impact = flatRing(0.63, 0.98, additive(0xffe889, 0.85))
    impact.position.y = 0.07
    g.add(impact)
  } else if (kind === 'shield' || kind === 'star') {
    const shield = kind === 'shield',
      tint = shield ? 0x49dfff : 0xffc84b
    const shell = mesh(new THREE.SphereGeometry(1, 16, 9), additive(tint, shield ? 0.15 : 0.105))
    shell.scale.set(1.41, 1.05, 2.68)
    shell.position.y = 0.83
    g.add(shell)
    const rim = flatRing(0.94, 1, additive(tint, 0.93))
    rim.scale.set(1.37, 2.53, 1)
    rim.position.y = 0.15
    g.add(rim)
    if (shield) {
      const shellWire = new THREE.LineSegments(
        new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1, 1)),
        new THREE.LineBasicMaterial({
          color: 0x68eaff,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        }),
      )
      shellWire.scale.copy(shell.scale)
      shellWire.position.copy(shell.position)
      g.add(shellWire)
    } else {
      // A tapered five-colour wake shares the car's world transform.
      const hues = [0xff695d, 0xffca54, 0x81e7a3, 0x61c6f7, 0xb398ff]
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.21
        const wake = new THREE.BufferGeometry()
        wake.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            [x - 0.095, 0.3, -1.82, x + 0.095, 0.3, -1.82, x * 0.68, 0.11, -5.9 + (i % 2) * 0.5],
            3,
          ),
        )
        g.add(mesh(wake, additive(hues[i], 0.9)))
      }
    }
  } else {
    const mark = canvasTexture((c) => {
      c.strokeStyle = '#ff6d49'
      c.lineWidth = 6
      c.lineCap = 'square'
      for (let i = 0; i < 4; i++) {
        c.save()
        c.translate(64, 64)
        c.rotate((i * Math.PI) / 2)
        c.beginPath()
        c.moveTo(-43, -22)
        c.lineTo(-43, -40)
        c.lineTo(-25, -40)
        c.stroke()
        c.restore()
      }
      c.fillStyle = '#ffe4bf'
      c.beginPath()
      c.moveTo(56, 12)
      c.lineTo(72, 12)
      c.lineTo(64, 22)
      c.fill()
    })
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: mark, depthWrite: false, depthTest: false, toneMapped: false }),
    )
    sprite.scale.setScalar(2)
    sprite.position.y = 2.45
    sprite.renderOrder = 5
    g.add(sprite)
  }
  return g
}

export class ItemVisuals {
  private readonly root = new THREE.Group()
  private readonly crateMesh: THREE.InstancedMesh
  private readonly halos: THREE.InstancedMesh
  private readonly dummy = new THREE.Object3D()
  private readonly pools = new Map<ItemActor, THREE.Group[]>()
  private readonly status = new Map<string, THREE.Group>()
  private readonly transients: {
    kind: 'emp' | 'lightning'
    actor: THREE.Group
    life: number
    max: number
    range: number
  }[] = []

  constructor(
    private ctx: ModeContext,
    private boxes: PickupBox[],
  ) {
    this.root.name = 'Item race'
    const faces = new THREE.MeshBasicMaterial({ map: crateFace(), toneMapped: false })
    this.crateMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.25, 1.25, 1.25),
      faces,
      boxes.length,
    )
    const glow = canvasTexture((c) => {
      const g = c.createRadialGradient(64, 64, 1, 64, 64, 60)
      g.addColorStop(0, 'rgba(164,241,255,.49)')
      g.addColorStop(0.54, 'rgba(65,224,255,.19)')
      g.addColorStop(0.69, 'rgba(109,249,255,.72)')
      g.addColorStop(0.75, 'rgba(65,229,255,.18)')
      g.addColorStop(1, 'rgba(47,227,255,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
    })
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshBasicMaterial({
        map: glow,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      boxes.length,
    )
    for (const m of [this.crateMesh, this.halos]) {
      m.frustumCulled = false
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.root.add(m)
    }
    boxes.forEach((_, i) => this.crateMesh.setColorAt(i, new THREE.Color(colors[i % colors.length])))
    ctx.scene.add(this.root)
    this.boxesAt(0)
  }

  take(kind: ItemActor) {
    let pool = this.pools.get(kind)
    if (!pool) {
      pool = []
      this.pools.set(kind, pool)
    }
    let actor = pool.find((item) => !item.visible)
    if (!actor) {
      actor = makeActor(kind)
      pool.push(actor)
      this.root.add(actor)
    }
    actor.visible = true
    actor.scale.setScalar(1)
    actor.rotation.set(0, 0, 0)
    return actor
  }

  place(actor: THREE.Object3D, distance: number, offset: number, shortcut = false, height = 0, yaw = 0) {
    const frame = this.ctx.track.sample(distance, offset, shortcut)
    actor.position.copy(frame.position)
    actor.position.y += height
    actor.rotation.order = 'YXZ'
    actor.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z) + yaw
    actor.rotation.x = -Math.asin(THREE.MathUtils.clamp(frame.tangent.y, -1, 1))
    actor.rotation.z = -Math.asin(THREE.MathUtils.clamp(frame.right.y, -1, 1))
  }
  flash(kind: 'emp' | 'lightning', target: VehicleState, range: number) {
    const actor = this.take(kind),
      max = kind === 'emp' ? 0.57 : 0.45
    this.place(actor, target.distance, target.offset, target.shortcut)
    this.transients.push({ kind, actor, life: max, max, range })
  }
  carStatus(car: VehicleState, locked: boolean) {
    for (const kind of ['shield', 'star', 'lock'] as const) {
      const key = car.id + kind,
        active =
          !car.eliminated &&
          !car.finished &&
          (kind === 'shield' ? car.shield > 0 : kind === 'star' ? car.star > 0 : locked)
      let obj = this.status.get(key)
      if (active) {
        if (!obj) {
          obj = this.take(kind)
          this.status.set(key, obj)
        }
        this.place(obj, car.distance, car.offset, car.shortcut, car.airborne, car.heading)
      } else if (obj) {
        obj.visible = false
        this.status.delete(key)
      }
    }
  }

  private boxesAt(time: number) {
    const d = this.dummy
    this.boxes.forEach((box, i) => {
      const visible = box.cooldown <= 0
      d.position.copy(box.position)
      d.position.y += 1.34 + 0.2 * Math.sin(time * 2.7 + i * 0.57)
      d.rotation.set(0.15, time * 1.22 + i * 0.93, 0.18)
      d.scale.setScalar(visible ? 1 : 0)
      d.updateMatrix()
      this.crateMesh.setMatrixAt(i, d.matrix)
      d.position.copy(box.position)
      d.position.y += 0.062
      d.rotation.set(-Math.PI / 2, 0, 0)
      d.scale.setScalar(visible ? 1 + 0.085 * Math.sin(time * 3 + i) : 0)
      d.updateMatrix()
      this.halos.setMatrixAt(i, d.matrix)
    })
    this.crateMesh.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true
  }
  step(dt: number, time: number) {
    this.boxesAt(time)
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const effect = this.transients[i]
      effect.life -= dt
      if (effect.life <= 0) {
        effect.actor.visible = false
        this.transients.splice(i, 1)
        continue
      }
      const t = 1 - effect.life / effect.max
      if (effect.kind === 'emp') effect.actor.scale.set(1 + t * effect.range, 1, 1 + t * effect.range)
      else effect.actor.scale.setScalar(0.8 + 0.2 * Math.cos(t * 23))
    }
  }
  dispose() {
    this.ctx.scene.remove(this.root)
    const geometry = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.Material>(),
      textures = new Set<THREE.Texture>()
    this.root.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.LineSegments ||
        obj instanceof THREE.Sprite
      ) {
        // Sprite geometry belongs to Three.js and is shared globally.
        if (!(obj instanceof THREE.Sprite)) geometry.add(obj.geometry)
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          materials.add(m)
          const map = (m as THREE.MeshBasicMaterial).map
          if (map) textures.add(map)
        }
      }
    })
    this.crateMesh.dispose()
    this.halos.dispose()
    geometry.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    textures.forEach((t) => t.dispose())
    this.root.clear()
    this.pools.clear()
    this.transients.length = 0
    this.status.clear()
  }
}
