import * as THREE from 'three'
import { coastHorizon } from './textures'

const hashNoise = `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise21(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
             mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
}
`

const skyShader = `
varying vec3 skyDirection;
uniform vec3 sunDir;
uniform sampler2D horizon;
${hashNoise}
void main() {
  vec3 d = normalize(skyDirection);
  float y = d.y, a = atan(d.z,d.x);
  vec3 col=mix(vec3(1.,.80,.62),vec3(.94,.60,.53),smoothstep(-.012,.09,y));
  col=mix(col,vec3(.68,.43,.55),smoothstep(.065,.23,y));
  col=mix(col,vec3(.39,.39,.57),smoothstep(.19,.50,y));
  col=mix(col,vec3(.19,.24,.40),smoothstep(.46,1.,y));
  float delta=length(d-sunDir);
  col+=vec3(.16,.10,.012)*exp(-3.8*delta);
  vec2 p=vec2(a*4.4,y*89.0+noise21(vec2(a*3.2,y*9.))*.92);
  float clouds=noise21(p)*.66+noise21(p*2.03)*.24+noise21(p*4.15)*.10;
  float thin=smoothstep(.56,.73,clouds)*smoothstep(.024,.085,y)*(1.-smoothstep(.36,.56,y));
  col=mix(col,vec3(.98,.73,.68),thin*.45);
  float radius=.073;
  float disc=1.-smoothstep(radius-.0009,radius+.0006,delta);
  float sy=(y-sunDir.y)/radius;
  float cut = 1.;
  cut*=smoothstep(.021,.035,abs(sy+.30));
  cut*=smoothstep(.034,.048,abs(sy+.49));
  cut*=smoothstep(.045,.061,abs(sy+.68));
  cut*=smoothstep(.056,.073,abs(sy+.86));
  vec3 sun=mix(vec3(1.,.46,.22),vec3(1.,.93,.59),smoothstep(-1.,.78,sy));
  col=mix(col,sun,disc*cut);
  vec4 hills=texture2D(horizon,vec2(a/6.2831853+.5,(y+.045)/.20));
  col=mix(col,hills.rgb,hills.a);
  gl_FragColor=vec4(col,1.);
}
`

export function addAtmosphere(scene: THREE.Scene) {
  scene.background = new THREE.Color('#da9a98')
  scene.fog = new THREE.FogExp2(0xcf9da7, 0.0026)
  const sun = new THREE.Vector3(0.795, 0.079, -0.61).normalize()
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 28),
    new THREE.ShaderMaterial({
      uniforms: { sunDir: { value: sun }, horizon: { value: coastHorizon() } },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      vertexShader: `varying vec3 skyDirection;
      void main(){ skyDirection=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
      fragmentShader: skyShader,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = -20
  scene.add(sky)

  const hemi = new THREE.HemisphereLight(0xffded1, 0x927f9d, 1.9)
  const key = new THREE.DirectionalLight(0xffdfbe, 2.6)
  key.position.set(32, 48, -40)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 0.5, far: 150 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00025
  key.shadow.normalBias = 0.022
  const rim = new THREE.DirectionalLight(0xaecaff, 0.9)
  rim.position.set(-30, 24, 40)
  scene.add(hemi, key, key.target, rim)

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(1630, 1630),
    new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, sunDir: { value: sun } },
      toneMapped: false,
      vertexShader: `varying vec3 worldPos;
      void main(){worldPos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);}`,
      fragmentShader: `varying vec3 worldPos; uniform float time; uniform vec3 sunDir;${hashNoise}
    void main(){
      vec3 toWater=worldPos-cameraPosition;
      float dist=length(toWater.xz);
      vec2 view=normalize(toWater.xz);
      vec2 p=worldPos.xz;
      float wave=noise21(p*vec2(.080,.82)+vec2(time*.09,time*.22))*.72+
                 noise21(p*vec2(.15,1.4)+vec2(time*.23,-time*.31))*.28;
      float glint=smoothstep(.61,.83,wave);
      float reflectAmt=exp(-12.*length(view-normalize(sunDir.xz)));
      vec3 sea=mix(vec3(.28,.43,.53),vec3(.65,.53,.60),smoothstep(14.,250.,dist));
      sea+=vec3(.07,.07,.075)*(wave-.45);
      sea+=vec3(1.,.65,.32)*glint*(.12+1.35*reflectAmt);
      sea=mix(sea,vec3(.69,.53,.61),smoothstep(230.,670.,dist)*.7);
      gl_FragColor=vec4(sea,1.);
    }`,
    }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(-60, -2.45, 0)
  scene.add(water)
  return (time: number) => {
    water.material.uniforms.time.value = time
  }
}
