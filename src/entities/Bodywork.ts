import * as THREE from 'three'

export type Point = [number, number, number]
type Colour = THREE.ColorRepresentation

/** Batch the small coachwork panels into one buffer for each surface material. */
export class Bodywork {
  private batches = new Map<
    THREE.Material,
    { positions: number[]; colors: number[]; smooth: Map<number, Point> }
  >()
  private shade = new THREE.Color()

  triangle(a: Point, b: Point, c: Point, material: THREE.Material, color: Colour = 0xffffff) {
    let batch = this.batches.get(material)
    if (!batch) {
      batch = { positions: [], colors: [], smooth: new Map() }
      this.batches.set(material, batch)
    }
    this.shade.set(color)
    batch.positions.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) batch.colors.push(this.shade.r, this.shade.g, this.shade.b)
  }

  quad(a: Point, b: Point, c: Point, d: Point, material: THREE.Material, color: Colour = 0xffffff) {
    this.triangle(a, b, d, material, color)
    this.triangle(b, c, d, material, color)
  }

  smoothQuad(points: Point[], normals: Point[], material: THREE.Material) {
    this.quad(points[0], points[1], points[2], points[3], material)
    const batch = this.batches.get(material)!
    const index = batch.positions.length / 3 - 6
    const order = [0, 1, 3, 1, 2, 3]
    for (let i = 0; i < 6; i++) batch.smooth.set(index + i, normals[order[i]])
  }

  box(center: Point, size: Point, material: THREE.Material, color: Colour = 0xffffff) {
    const [x, y, z] = center
    const [w, h, l] = size.map((n) => n / 2)
    const [a, b, c, d, e, f, g, i]: Point[] = [
      [x - w, y - h, z - l],
      [x + w, y - h, z - l],
      [x + w, y + h, z - l],
      [x - w, y + h, z - l],
      [x - w, y - h, z + l],
      [x + w, y - h, z + l],
      [x + w, y + h, z + l],
      [x - w, y + h, z + l],
    ]
    this.quad(e, f, g, i, material, color)
    this.quad(b, a, d, c, material, color)
    this.quad(f, b, c, g, material, color)
    this.quad(a, e, i, d, material, color)
    this.quad(i, g, c, d, material, color)
    this.quad(a, b, f, e, material, color)
  }

  /** A square-section extrusion, useful for window seals and machined ribs. */
  beam(start: Point, end: Point, width: number, material: THREE.Material, color: Colour = 0xffffff) {
    const a = new THREE.Vector3(...start)
    const b = new THREE.Vector3(...end)
    const dir = new THREE.Vector3().subVectors(b, a).normalize()
    const u = new THREE.Vector3()
      .crossVectors(
        dir,
        Math.abs(dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0),
      )
      .normalize()
      .multiplyScalar(width / 2)
    const v = new THREE.Vector3()
      .crossVectors(dir, u)
      .normalize()
      .multiplyScalar(width / 2)
    const corners = (p: THREE.Vector3) =>
      [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].map(([i, j]) => p.clone().addScaledVector(u, i).addScaledVector(v, j).toArray() as Point)
    const f = corners(a),
      r = corners(b)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      this.quad(f[i], f[j], r[j], r[i], material, color)
    }
  }

  build(): THREE.Group {
    const group = new THREE.Group()
    for (const [material, data] of this.batches) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3))
      if ((material as THREE.MeshStandardMaterial).map) {
        const uv: number[] = []
        for (let i = 0; i < data.positions.length; i += 3) {
          uv.push(0.5 + data.positions[i] * 0.56, (data.positions[i + 1] - 0.817) / 0.46)
        }
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      }
      geometry.computeVertexNormals()
      const normals = geometry.getAttribute('normal')
      for (const [vertex, normal] of data.smooth) normals.setXYZ(vertex, ...normal)
      geometry.computeBoundingSphere()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = true
      group.add(mesh)
    }
    return group
  }
}
