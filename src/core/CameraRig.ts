import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { RaceCar } from '../entities/RaceCar'
import type { VehicleState } from '../physics/RaceSimulation'
import type { RaceCourse, TrackPath } from '../track/TrackPath'

export class CameraRig {
  readonly camera = new PerspectiveCamera(54, 1, 0.075, 1100)
  mode = 0
  private target = new Vector3()
  private desired = new Vector3()
  private aim = new Vector3()
  private forward = new Vector3()
  private width = 1
  private height = 1
  private finishSide=-1
  private previousFinish=-1

  resize(width: number, height: number) {
    this.width = width
    this.height = height
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }
  showcase(car: RaceCar,time=0) {
    const mobile = this.width <= 650
    const aspect = this.width / this.height
    const halfHorizontal = mobile ? 0.39+.025*Math.min(time/4,1) : 0.705
    const fittedFov = MathUtils.radToDeg(2 * Math.atan(halfHorizontal / aspect))
    this.camera.fov = Math.max(mobile ? 36 : 30, fittedFov)
    // The first frame matches the original cover. A full lap takes about 64 seconds.
    const phase=time*.098
    const bearing=Math.atan2(-5.2,4.65)+phase
    const radius=Math.hypot(5.2,4.65)+.13*Math.sin(phase)
    this.desired.set(Math.sin(bearing)*radius,1.75+.37*Math.sin(phase)**2+
      (car.framingHeight-.81)*.7,Math.cos(bearing)*radius)
    this.desired.applyQuaternion(car.root.quaternion)
    this.camera.position.copy(car.root.position).add(this.desired)
    this.aim.copy(car.root.position)
    this.aim.y += car.framingHeight
    this.camera.lookAt(this.aim)
    // Shift the lens to give the menu title its own area of the frame.
    this.camera.setViewOffset(
      this.width,
      this.height,
      this.width * (mobile ? 0.018 : -0.185),
      this.height * (mobile ? -0.19 : -0.065),
      this.width,
      this.height,
    )
    this.camera.updateProjectionMatrix()
  }

  /** Five-second finish shot, evaluated against the moving car at each frame. */
  celebrate(car:RaceCar,time:number,track?:Pick<TrackPath,'mapPoints'>) {
    if(this.camera.view?.enabled)this.camera.clearViewOffset()
    const base=car.root.position, t=MathUtils.clamp(time/5,0,1)
    this.forward.set(0,0,1).applyQuaternion(car.root.quaternion)
    const heading=Math.atan2(this.forward.x,this.forward.z)
    if(this.previousFinish<0||time<this.previousFinish){
      this.finishSide=-1
      if(track){
        const points=track.mapPoints
        let nearest=points[0],min=Infinity
        for(const p of points){
          const d=p.distanceToSquared(base)
          if(d<min){min=d;nearest=p}
        }
        if(nearest){
          const lane=(nearest.x-base.x)*Math.cos(heading)-(nearest.z-base.z)*Math.sin(heading)
          if(Math.abs(lane)>.55)this.finishSide=Math.sign(lane)
        }
      }
    }
    this.previousFinish=time
    const eased=t*t*(3-2*t)
    const angle=heading+this.finishSide*MathUtils.lerp(2.49,.18,eased)
    const radius=6.5+1.45*t
    this.camera.position.set(base.x+Math.sin(angle)*radius,base.y+1.53+1.08*t,base.z+Math.cos(angle)*radius)
    this.aim.copy(base).addScaledVector(this.forward,.25+.52*t)
    this.aim.y+=car.framingHeight
    this.camera.fov=Math.max(39,MathUtils.radToDeg(2*Math.atan(.63/(this.width/this.height))))
    this.camera.lookAt(this.aim)
    this.camera.updateProjectionMatrix()
  }
  race(
    dt: number,
    car: RaceCar,
    state: VehicleState,
    track: RaceCourse,
    shake: number,
    snap = false,
    closeTraffic = false,
  ) {
    this.previousFinish=-1
    if (this.camera.view?.enabled) this.camera.clearViewOffset()
    const frame = track.sample(state.distance, 0, state.shortcut)
    const speed = Math.abs(state.speed)
    this.forward.set(0, 0, 1).applyQuaternion(car.root.quaternion)
    const base = car.root.position
    const fov = this.mode === 2 ? 49 : this.mode === 1 ? 71 : 55
    const targetFov =
      fov + (state.boosting || state.star > 0 || state.trackBoost > 0 ? 12 : Math.min(speed / 15, 4))
    this.camera.fov = snap
      ? targetFov
      : MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-dt * 4))
    if (this.mode === 0) {
      const trail = closeTraffic ? 6.3 : 7.9 + speed * 0.033
      const scale = track.roadAt(state.distance, state.shortcut).progressScale
      this.desired.copy(
        track.sample(state.distance - trail * scale, state.offset, state.shortcut).position,
      )
      this.desired.y += (closeTraffic ? 5.25 : 3.4) + speed * 0.007 + state.airborne * 0.72
      this.aim.copy(
        track.sample(
          state.distance + (closeTraffic ? 5.5 : 8.4 + speed * 0.052) * scale,
          state.offset * 0.8,
          state.shortcut,
        ).position,
      )
      this.aim.y += 0.8
    } else if (this.mode === 1) {
      const [ahead,eyeHeight]=car.hoodEye
      this.desired.copy(base).addScaledVector(this.forward, ahead)
      this.desired.y += eyeHeight
      this.aim.copy(this.desired).addScaledVector(this.forward, 23)
      this.aim.y -= 1.35
    } else {
      this.desired.copy(base).addScaledVector(frame.tangent, -10)
      this.desired.y += 33
      this.aim.copy(base).addScaledVector(frame.tangent, 5.4)
    }
    if (snap || this.mode === 1) {
      this.camera.position.copy(this.desired)
      this.target.copy(this.aim)
    } else {
      this.camera.position.lerp(this.desired, 1 - Math.exp(-dt * (this.mode === 0 ? 9 : 6)))
      this.target.lerp(this.aim, 1 - Math.exp(-dt * 10))
    }
    this.camera.lookAt(this.target)
    if (shake > 0.08) {
      this.camera.rotateZ(Math.sin(performance.now() * 0.06) * shake * 0.018)
      this.camera.rotateX(Math.cos(performance.now() * 0.083) * shake * 0.01)
    }
    this.camera.updateProjectionMatrix()
  }
}
