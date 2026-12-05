import * as THREE from 'three'
import { isTouchDevice } from '../core/device'

/** The smoke and exhaust share a fixed-size particle system and one draw call. */
class ExhaustParticles {
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly capacity = isTouchDevice() ? 84 : 180
  private readonly position = new Float32Array(this.capacity * 3)
  private readonly velocity = new Float32Array(this.capacity * 3)
  private readonly life = new Float32Array(this.capacity)
  private readonly duration = new Float32Array(this.capacity)
  private readonly radii = new Float32Array(this.capacity)
  private readonly kinds = new Float32Array(this.capacity)
  private readonly phases = new Float32Array(this.capacity)
  private readonly geometry = new THREE.BufferGeometry()
  private next = 0

  constructor(scene: THREE.Scene) {
    for (const [name, buffer, size] of [
      ['position', this.position, 3],
      ['age', this.life, 1],
      ['duration', this.duration, 1],
      ['radius', this.radii, 1],
      ['kind', this.kinds, 1],
      ['phase', this.phases, 1],
    ] as const) {
      this.geometry.setAttribute(
        name,
        new THREE.BufferAttribute(buffer, size).setUsage(THREE.DynamicDrawUsage),
      )
    }
    const material = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float age, duration, radius, kind, phase;
        varying float opacity, plume, angle;
        void main(){
          float alive=step(0.0001,age);
          float t=clamp(1.0-age/max(duration,0.001),0.0,1.0);
          opacity=alive*(1.0-t)*(kind>.5 ? .88 : .49);
          plume=kind;
          angle=phase+t*1.2;
          vec4 p=modelViewMatrix*vec4(position,1.0);
          gl_Position=projectionMatrix*p;
          float r=radius*(kind>.5 ? 1.0-t*.68 : .68+t*1.55);
          gl_PointSize=clamp(r*410.0/max(-p.z,1.0),1.0,108.0);
        }`,
      fragmentShader: `
        varying float opacity, plume, angle;
        void main(){
          if(opacity<.003) discard;
          vec2 p=gl_PointCoord*2.0-1.0;
          float r=length(p);
          float a=atan(p.y,p.x)+angle;
          float scallop=plume>.5?0.0:.058*(sin(a*3.0)+.55*sin(a*5.0+1.7));
          float alpha=1.0-smoothstep(.13,1.0,r+scallop);
          vec3 rgb=plume>.5 ? mix(vec3(.94,.97,1.),vec3(.12,.64,.98),r) :
              mix(vec3(.91,.88,.87),vec3(.74,.73,.77),r);
          gl_FragColor=vec4(rgb,alpha*opacity);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    })
    const points = new THREE.Points(this.geometry, material)
    this.points = points
    points.visible = false
    points.frustumCulled = false
    points.renderOrder = 3
    scene.add(points)
  }

  emit(p: THREE.Vector3, back: THREE.Vector3, flame: boolean) {
    const i = this.next,
      j = i * 3
    this.next = (this.next + 1) % this.capacity
    this.position[j] = p.x
    this.position[j + 1] = p.y
    this.position[j + 2] = p.z
    const velocity = flame ? 5 + Math.random() * 3 : 1 + Math.random()
    this.velocity[j] = back.x * velocity + (Math.random() - 0.5) * (flame ? 0.4 : 1.7)
    this.velocity[j + 1] = (flame ? 0.1 : 0.75) + Math.random() * (flame ? 0.24 : 0.85)
    this.velocity[j + 2] = back.z * velocity + (Math.random() - 0.5) * (flame ? 0.4 : 1.7)
    this.duration[i] = flame ? 0.12 + Math.random() * 0.11 : 0.64 + Math.random() * 0.45
    this.life[i] = this.duration[i]
    this.radii[i] = flame ? 0.22 + Math.random() * 0.13 : 0.64 + Math.random() * 0.38
    this.phases[i] = Math.random() * Math.PI * 2
    this.kinds[i] = flame ? 1 : 0
  }

  update(dt: number, emitted: boolean) {
    if (!this.points.visible && !emitted) return
    let active = false
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] = Math.max(0, this.life[i] - dt)
      const j = i * 3
      this.position[j] += this.velocity[j] * dt
      this.position[j + 1] += this.velocity[j + 1] * dt
      this.position[j + 2] += this.velocity[j + 2] * dt
      active ||= this.life[i] > 0
    }
    this.points.visible = active || emitted
    if (active || emitted) {
      this.geometry.attributes.position.needsUpdate = true
      this.geometry.attributes.age.needsUpdate = true
    }
    if (emitted) {
      for (const name of ['duration', 'radius', 'kind', 'phase'])
        this.geometry.attributes[name].needsUpdate = true
    }
  }

  reset() {
    this.points.visible = false
    this.life.fill(0)
    this.geometry.attributes.age.needsUpdate = true
    this.next = 0
  }
  dispose() {
    this.points.removeFromParent()
    this.geometry.dispose()
    this.points.material.dispose()
  }
}

export class DrivingEffects {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly particles: ExhaustParticles
  private readonly geometry = new THREE.BufferGeometry()
  private readonly mobile = isTouchDevice()
  private readonly markCapacity = this.mobile ? 360 : 900
  private readonly marks = new Float32Array(this.markCapacity * 18)
  private readonly previous = [new THREE.Vector3(), new THREE.Vector3()]
  private readonly contact = [new THREE.Vector3(), new THREE.Vector3()]
  private readonly center = new THREE.Vector3()
  private readonly backward = new THREE.Vector3()
  private readonly trailSide = new THREE.Vector3()
  private connected = false
  private cursor = 0
  private markCount = 0
  private smokeClock = 0
  private flameClock = 0

  constructor(scene: THREE.Scene) {
    this.particles = new ExhaustParticles(scene)
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.marks, 3).setUsage(THREE.DynamicDrawUsage),
    )
    const material = new THREE.MeshBasicMaterial({
      color: 0x272532,
      transparent: true,
      opacity: 0.61,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -2,
    })
    const mesh = new THREE.Mesh(this.geometry, material)
    this.mesh = mesh
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    this.geometry.setDrawRange(0, 0)
    scene.add(mesh)
  }

  private mark(a: THREE.Vector3, b: THREE.Vector3) {
    const side = this.trailSide
      .set(b.z - a.z, 0, a.x - b.x)
      .normalize()
      .multiplyScalar(0.096)
    const offset = this.cursor * 18
    const corners = [a, b, b, a, b, a],
      signs = [-1, -1, 1, -1, 1, 1]
    for (let i = 0; i < 6; i++) {
      const p = corners[i],
        j = offset + i * 3
      this.marks[j] = p.x + side.x * signs[i]
      this.marks[j + 1] = p.y
      this.marks[j + 2] = p.z + side.z * signs[i]
    }
    this.cursor = (this.cursor + 1) % this.markCapacity
    this.markCount = Math.min(this.markCapacity, this.markCount + 1)
    this.geometry.setDrawRange(0, this.markCount * 6)
    this.geometry.attributes.position.needsUpdate = true
  }

  update(dt: number, car: THREE.Group, speed: number, drift: number, nitro: boolean) {
    const slipping = Math.abs(drift) > 0.13 && Math.abs(speed) > 5
    const smoke = slipping && (this.smokeClock -= dt) <= 0
    const flame = nitro && (this.flameClock -= dt) <= 0
    if (smoke) this.smokeClock = this.mobile ? 0.073 : 0.041
    if (flame) this.flameClock = this.mobile ? 0.055 : 0.031
    if (slipping || flame) {
      car.updateWorldMatrix(true, false)
      this.backward.set(0, 0, -1).transformDirection(car.matrixWorld)
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1
        const contact = this.contact[i].set(s * 0.887, 0.045, -1.39).applyMatrix4(car.matrixWorld)
        if (smoke) this.particles.emit(contact, this.backward, false)
        if (flame)
          this.particles.emit(
            this.center.set(s * 0.67, 0.321, -2.56).applyMatrix4(car.matrixWorld),
            this.backward,
            true,
          )
      }
    }
    if (slipping) {
      const moved = this.previous[0].distanceToSquared(this.contact[0])
      if (this.connected && moved > 0.013 && moved < 30) {
        for (let i = 0; i < 2; i++) this.mark(this.previous[i], this.contact[i])
      }
      if (!this.connected || moved > 0.013) {
        for (let i = 0; i < 2; i++) this.previous[i].copy(this.contact[i])
      }
    }
    this.connected = slipping
    this.particles.update(dt, smoke || flame)
  }

  reset() {
    this.connected = false
    this.cursor = 0
    this.markCount = 0
    this.geometry.setDrawRange(0, 0)
    this.particles.reset()
    this.flameClock = this.smokeClock = 0
  }
  dispose() {
    this.particles.dispose()
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.mesh.material.dispose()
  }
}
