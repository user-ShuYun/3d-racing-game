import * as T from 'three'
import { isTouchDevice } from '../core/device'

/** One draw call serves box shards, flying debris and elimination explosions. */
export class BurstPool {
  private readonly mobile = isTouchDevice()
  private readonly count = this.mobile ? 96 : 224
  private readonly mesh = new T.InstancedMesh(
    new T.TetrahedronGeometry(1),
    new T.MeshBasicMaterial(),
    this.count,
  )
  private readonly pieces = Array.from({ length: this.count }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    life: 0,
    size: 0,
    ground: 0,
  }))
  private readonly pose = new T.Object3D()
  private readonly tint = new T.Color()
  private next = 0
  private remaining = 0
  constructor(scene: T.Scene) {
    this.mesh.name = 'Race event debris'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.mesh)
  }
  spawn(origin: T.Vector3, color: number, amount = 18) {
    const limit = Math.min(this.count, this.mobile ? Math.ceil(amount * 0.55) : amount)
    for (let i = 0; i < limit; i++) {
      const n = this.next++ % this.count,
        p = this.pieces[n]
      p.p.copy(origin)
      p.p.y += 0.55
      p.v.set((Math.random() - 0.5) * 13, 2 + Math.random() * 9, (Math.random() - 0.5) * 13)
      p.life = 0.45 + Math.random() * 0.65
      p.size = 0.07 + Math.random() * 0.19
      p.ground = origin.y + 0.03
      this.mesh.setColorAt(n, this.tint.set(color).multiplyScalar(0.7 + Math.random() * 0.6))
    }
    this.remaining = 1.2
    this.mesh.visible = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
  step(dt: number) {
    if (!this.mesh.visible) return
    this.remaining -= dt
    if (this.remaining <= 0) {
      this.mesh.visible = false
      return
    }
    for (let i = 0; i < this.count; i++) {
      const s = this.pieces[i]
      s.life = Math.max(0, s.life - dt)
      if (s.life > 0) {
        s.v.y -= 16 * dt
        s.p.addScaledVector(s.v, dt)
        if (s.p.y < s.ground) {
          s.p.y = s.ground
          s.v.y = Math.abs(s.v.y) * 0.27
        }
        this.pose.position.copy(s.p)
        this.pose.rotation.set(i + s.life * 4, s.life * 6 + i, s.life * 3)
      }
      this.pose.scale.setScalar(Math.min(1, s.life * 6) * s.size)
      this.pose.updateMatrix()
      this.mesh.setMatrixAt(i, this.pose.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
