import * as THREE from 'three'

// Instances share one unit cube. Per-instance colors allow a whole stretch of
// roadside furniture to render in a single draw call.
export class SceneryBoxes {
  private transforms: THREE.Matrix4[] = []
  private colors: THREE.Color[] = []
  private cursor = new THREE.Object3D()

  box(at: THREE.Vector3, x: number, y: number, z: number, color: string, yaw = 0, tilt = 0) {
    this.cursor.position.copy(at)
    this.cursor.rotation.set(0, yaw, 0)
    this.cursor.rotateZ(tilt)
    this.cursor.scale.set(x, y, z)
    this.capture(color)
  }

  beam(a: THREE.Vector3, b: THREE.Vector3, width: number, height: number, color: string) {
    const diff = b.clone().sub(a),
      length = diff.length()
    this.cursor.position.copy(a).lerp(b, 0.5)
    this.cursor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), diff.normalize())
    this.cursor.scale.set(width, height, length + 0.035)
    this.capture(color)
  }

  private capture(color: string) {
    this.cursor.updateMatrix()
    this.transforms.push(this.cursor.matrix.clone())
    this.colors.push(new THREE.Color(color))
  }

  finish(scene: THREE.Scene, luminous = false) {
    if (!this.transforms.length) return
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      luminous ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.84 }),
      this.transforms.length,
    )
    this.transforms.forEach((m, i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, this.colors[i])
    })
    mesh.castShadow = !luminous
    mesh.receiveShadow = true
    scene.add(mesh)
  }
}
