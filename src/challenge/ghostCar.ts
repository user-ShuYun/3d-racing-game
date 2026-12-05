import {
  AdditiveBlending, BufferGeometry, CylinderGeometry, EdgesGeometry, Float32BufferAttribute,
  Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  Scene,
} from 'three'

function shell(rows: number[][]) {
  const vertices: number[] = [], indices: number[] = []
  rows.forEach(([z, width, bottom, top, roof], i) => {
    vertices.push(-width,bottom,z, -roof,top,z, roof,top,z, width,bottom,z)
    if (i > 0) for (let j = 0; j < 4; j++) {
      const a = (i - 1) * 4 + j, b = (i - 1) * 4 + (j + 1) % 4
      indices.push(a, a + 4, b, b, a + 4, b + 4)
    }
  })
  const n = vertices.length / 3
  indices.push(0,1,2, 0,2,3, n-4,n-2,n-3, n-4,n-1,n-2)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  return geometry
}

/** Cosmetic only. No physics state, light or shadow-casting objects. */
export class GhostCar {
  readonly root = new Group()
  private readonly surface: MeshBasicMaterial
  private readonly stroke: LineBasicMaterial
  private readonly geometries: BufferGeometry[] = []
  private readonly wheels: InstancedMesh

  constructor(scene: Scene, imported: boolean) {
    const color = imported ? 0xf6a1ff : 0x64ffe4
    this.surface = new MeshBasicMaterial({ color, transparent: true, opacity: .24,
      depthWrite: false, blending: AdditiveBlending, toneMapped: false })
    this.stroke = new LineBasicMaterial({ color, transparent: true, opacity: .82,
      depthWrite: false, blending: AdditiveBlending, toneMapped: false })
    this.root.name = imported ? '挑战者幽灵' : '个人单圈幽灵'
    this.root.visible = false
    const body = shell([[-2.18,.84,.27,.63,.82],[-1.42,1.00,.21,.77,.87],[.44,1.01,.21,.72,.88],[2.19,.84,.27,.44,.79]])
    const glass = shell([[-1.28,.74,.70,.79,.72],[-.78,.72,.72,1.16,.58],[-.05,.71,.71,1.23,.59],[.83,.76,.66,.72,.73]])
    const wing = shell([[-2.14,1.05,.91,.99,1.04],[-1.89,1.05,.91,.98,1.04]])
    for (const geometry of [body, glass, wing]) {
      const contour = new EdgesGeometry(geometry, 12)
      this.geometries.push(geometry, contour)
      this.root.add(new Mesh(geometry, this.surface), new LineSegments(contour, this.stroke))
    }
    const wheel = new CylinderGeometry(.37, .37, .18, 12)
    wheel.rotateZ(Math.PI / 2)
    this.geometries.push(wheel)
    this.wheels = new InstancedMesh(wheel, this.surface, 4)
    let i = 0
    for (const x of [-.91,.91]) for (const z of [-1.32,1.36]) {
      this.wheels.setMatrixAt(i++, new Matrix4().makeTranslation(x, .38, z))
    }
    this.root.add(this.wheels)
    scene.add(this.root)
  }

  setDistanceToPlayer(metres: number) {
    const fade = Math.min(1, metres / 3)
    this.surface.opacity = .075 + .165 * fade
    this.stroke.opacity = .28 + .54 * fade
  }

  dispose() {
    this.root.removeFromParent()
    this.wheels.dispose()
    for (const geometry of this.geometries) geometry.dispose()
    this.surface.dispose()
    this.stroke.dispose()
    this.root.clear()
  }
}
