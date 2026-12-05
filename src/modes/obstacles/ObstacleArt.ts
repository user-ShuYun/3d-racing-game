import * as T from 'three'
import type { TrackSample } from '../../track/CoastTrack'

type Shape = 'box' | 'ball' | 'drum' | 'ring' | 'wedge'
type Paint = 'steel' | 'dark' | 'orange' | 'white' | 'red' | 'cyan' | 'wood' | 'warning' | 'patch'
type Part = { node: T.Object3D; shape: Shape; paint: Paint; dynamic: boolean }
function stripes() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  c.fillStyle = '#231e25'
  c.fillRect(0, 0, 64, 64)
  c.fillStyle = '#ffcd44'
  for (let x = -64; x < 128; x += 32) {
    c.beginPath()
    c.moveTo(x, 0)
    c.lineTo(x + 16, 0)
    c.lineTo(x - 48, 64)
    c.lineTo(x - 64, 64)
    c.fill()
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}
function wedge() {
  const tri = new T.Shape()
  tri.moveTo(-0.5, 0)
  tri.lineTo(0.5, 1)
  tri.lineTo(0.5, 0)
  tri.closePath()
  const geo = new T.ExtrudeGeometry(tri, { depth: 1, bevelEnabled: false })
  geo.translate(0, 0, -0.5)
  geo.rotateY(-Math.PI / 2)
  return geo
}
/** Static and moving parts are instanced separately, so only animated matrices are uploaded. */
export class ObstacleArt {
  readonly root = new T.Group()
  private readonly pattern = stripes()
  private readonly geometries: Record<Shape, T.BufferGeometry> = {
    box: new T.BoxGeometry(1, 1, 1),
    ball: new T.IcosahedronGeometry(0.5, 1),
    drum: new T.CylinderGeometry(0.5, 0.55, 1, 10),
    ring: new T.TorusGeometry(1, 0.085, 6, 30),
    wedge: wedge(),
  }
  private readonly materials: Record<Paint, T.Material> = {
    steel: new T.MeshStandardMaterial({ color: 0x727a8a, metalness: 0.34, roughness: 0.52 }),
    dark: new T.MeshStandardMaterial({ color: 0x292936 }),
    wood: new T.MeshStandardMaterial({ color: 0xb67c49 }),
    orange: new T.MeshBasicMaterial({ color: 0xff7028 }),
    white: new T.MeshBasicMaterial({ color: 0xffecd3 }),
    red: new T.MeshBasicMaterial({ color: 0xff3458 }),
    cyan: new T.MeshBasicMaterial({ color: 0x56ffe5 }),
    warning: new T.MeshBasicMaterial({ map: this.pattern }),
    patch: new T.MeshStandardMaterial({ color: 0x53253f, emissive: 0x3c192a, roughness: 0.19 }),
  }
  private work = new Map<string, Part[]>()
  private batches: { mesh: T.InstancedMesh; parts: Part[]; moving: boolean }[] = []
  constructor(scene: T.Scene) {
    this.root.name = 'Obstacle Rush'
    scene.add(this.root)
  }
  frame(sample: TrackSample) {
    const frame = new T.Object3D()
    frame.position.copy(sample.position)
    frame.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(
        sample.normal.clone().cross(sample.tangent).normalize(),
        sample.normal,
        sample.tangent,
      ),
    )
    return frame
  }
  part(
    parent: T.Object3D,
    shape: Shape,
    paint: Paint,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    moving = false,
  ) {
    const node = new T.Object3D()
    parent.add(node)
    node.position.set(x, y, z)
    node.scale.set(sx, sy, sz)
    const key = shape + paint + moving,
      list = this.work.get(key) ?? []
    list.push({ node, shape, paint, dynamic: moving })
    this.work.set(key, list)
    return node
  }
  finish() {
    for (const parts of this.work.values()) {
      const first = parts[0],
        mesh = new T.InstancedMesh(
          this.geometries[first.shape],
          this.materials[first.paint],
          parts.length,
        )
      mesh.frustumCulled = false
      if (first.dynamic) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      this.batches.push({ mesh, parts, moving: first.dynamic })
      this.root.add(mesh)
    }
    this.work.clear()
    this.update(true)
  }
  update(all = false) {
    for (const { mesh, parts, moving } of this.batches) {
      if (!moving && !all) continue
      parts.forEach(({ node }, i) => {
        node.updateWorldMatrix(true, false)
        mesh.setMatrixAt(i, node.matrixWorld)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }
  dispose() {
    this.root.removeFromParent()
    this.batches.forEach((b) => b.mesh.dispose())
    this.batches.length = 0
    Object.values(this.geometries).forEach((g) => g.dispose())
    Object.values(this.materials).forEach((m) => m.dispose())
    this.pattern.dispose()
    this.root.clear()
  }
}
