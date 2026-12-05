import * as THREE from 'three'
import { isTouchDevice } from '../core/device'
import type { CoastTrack } from './CoastTrack'
import { SceneryBoxes } from './SceneryBoxes'
import { seeded } from './textures'

function weather(scene: THREE.Scene, snow: boolean) {
  const random = seeded(snow ? 802 : 961),
    points: number[] = []
  const count = Math.round((snow ? 440 : 580) * (isTouchDevice() ? .45 : 1))
  for (let i = 0; i < count; i++) {
    const x = random() * 54,
      y = random() * 34,
      z = random() * 54
    points.push(x, y, z)
    if (!snow) points.push(x, y, z)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geo.setAttribute(
    'tip',
    new THREE.Float32BufferAttribute(
      Array.from({ length: points.length / 3 }, (_, i) => (snow ? 0 : i % 2)),
      1,
    ),
  )
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, snow: { value: snow ? 1 : 0 } },
    vertexShader: `uniform float time,snow;attribute float tip;varying float fade;
    void main(){ vec3 span=vec3(54.,34.,54.);vec3 fall=vec3(time*(snow>.5 ? .55:2.2),-time*(snow>.5 ? 1.35:18.),0.);
      vec3 d=mod(position+fall-cameraPosition+span*.5,span)-span*.5;
      d+=vec3(.055,-.60,-.02)*tip;
      if(snow>.5)d.x+=sin(time+position.z)*.28;
      vec4 mv=viewMatrix*vec4(cameraPosition+d,1.);gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(26./max(-mv.z,1.),1.,3.);fade=1.-smoothstep(5.,27.,length(d));}`,
    fragmentShader: `uniform float snow;varying float fade;void main(){gl_FragColor=vec4(mix(vec3(.50,.68,.92),vec3(.91,.97,1.),snow),fade*mix(.29,.67,snow));}`,
  })
  const particles = snow ? new THREE.Points(geo, mat) : new THREE.LineSegments(geo, mat)
  particles.frustumCulled = false
  particles.renderOrder = 4
  scene.add(particles)
  return (t: number) => {
    mat.uniforms.time.value = t
  }
}

export function addThemeSky(scene: THREE.Scene, track: CoastTrack) {
  const icy = track.definition.id === 'glacier',
    city = track.definition.id === 'city'
  scene.fog = new THREE.FogExp2(
    icy ? 0xb8cedc : city ? 0x33304d : 0x282838,
    icy ? 0.00265 : city ? 0.0038 : 0.0032,
  )
  scene.background = new THREE.Color(icy ? 0xbcd8ea : 0x171827)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: { day: { value: icy ? 1 : 0 }, city: { value: city ? 1 : 0 } },
    vertexShader: `varying vec3 direction;void main(){direction=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,
    fragmentShader: `varying vec3 direction;uniform float day,city;
    float hash(vec2 p){return fract(sin(dot(p,vec2(49.5,159.1)))*43758.54);}
    void main(){vec3 d=normalize(direction);float elev=max(0.,d.y),az=atan(d.z,d.x);
      vec3 n=mix(mix(vec3(.31,.29,.41),vec3(.075,.087,.17),smoothstep(0.,.30,elev)),vec3(.018,.028,.080),smoothstep(.20,.78,elev));
      vec3 sky=mix(n,mix(vec3(.87,.91,.94),vec3(.26,.55,.77),smoothstep(0.,.57,elev)),day);
      vec3 light=normalize(vec3(.77,day>.5?.18:.14,-.65));float delta=length(d-light);
      sky+=mix(vec3(.13,.16,.22),vec3(.30,.24,.16),day)*exp(-10.*delta);
      sky=mix(sky,mix(vec3(.80,.87,.97),vec3(1.,.95,.85),day),1.-smoothstep(.031,.033,delta));
      vec2 uv=vec2(az,d.y)*243.;float stars=step(.987,hash(floor(uv)))*(1.-smoothstep(.04,.26,length(fract(uv)-.5)));
      sky+=stars*(1.-day)*(1.-city*.72)*smoothstep(.035,.25,elev)*.79;
      gl_FragColor=vec4(sky,1.);}`,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 22), mat)
  sky.renderOrder = -20
  sky.frustumCulled = false
  scene.add(sky)
  const hemi = new THREE.HemisphereLight(icy ? 0xe8f7ff : 0xbdd4f9, icy ? 0xa7c2d8 : 0x6c6581, icy ? 1.95 : 1.32)
  const sun = new THREE.DirectionalLight(icy ? 0xfff1da : 0xc4deff, icy ? 2.3 : 1.9)
  sun.position.set(32, 48, -40)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 0.5, far: 150 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.022
  const fill = new THREE.DirectionalLight(city ? 0xe598da : icy ? 0xc4deff : 0x849ad0, icy ? 0.62 : 0.6)
  fill.position.set(-38, 26, 36)
  scene.add(hemi, sun, sun.target, fill)
  if (city || icy) return weather(scene, icy)
  return (_time: number) => {}
}

function peaks(scene: THREE.Scene, track: CoastTrack, snow: boolean) {
  const random = seeded(snow ? 46903 : 976),
    pos: number[] = [],
    cols: number[] = []
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, col: THREE.Color) => {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z)
      cols.push(col.r, col.g, col.b)
    }
  }
  const bounds = new THREE.Box3().setFromPoints(track.mapPoints),
    center = bounds.getCenter(new THREE.Vector3())
  for (let m = 0; m < 47; m++) {
    const a = (m / 47) * Math.PI * 2 + random() * 0.052,
      r = 260 + random() * 156
    const base = new THREE.Vector3(center.x + Math.cos(a) * r, -31, center.z + Math.sin(a) * r)
    const radius = 41 + random() * 72,
      h = (snow ? 65 : 50) + random() * (snow ? 125 : 108)
    // The distant massif may enclose a concave layout. Push its full footprint
    // beyond the road rather than relying on a fixed circle around the map.
    const footprint = radius * 1.31 + 22
    while (track.mapPoints.some((p) => Math.hypot(p.x - base.x, p.z - base.z) < footprint)) {
      base.x += Math.cos(a) * 24
      base.z += Math.sin(a) * 24
    }
    const tip = base
      .clone()
      .add(new THREE.Vector3((random() - 0.5) * radius * 0.48, h, (random() - 0.5) * radius * 0.48))
    const low: THREE.Vector3[] = [],
      mid: THREE.Vector3[] = [],
      high: THREE.Vector3[] = []
    for (let i = 0; i < 9; i++) {
      const dir = (i / 9) * Math.PI * 2,
        rr = radius * (0.84 + random() * 0.36)
      const p = base.clone().add(new THREE.Vector3(Math.cos(dir) * rr, 0, Math.sin(dir) * rr))
      low.push(p)
      mid.push(
        p
          .clone()
          .lerp(tip, 0.37 + random() * 0.15)
          .add(new THREE.Vector3((random() - 0.5) * radius * 0.25, 0, (random() - 0.5) * radius * 0.25)),
      )
      high.push(p.clone().lerp(tip, 0.64 + random() * 0.22))
    }
    for (let i = 0; i < 9; i++) {
      const j = (i + 1) % 9
      const face = (c: string) => new THREE.Color(c).multiplyScalar(0.8 + random() * 0.25)
      const shadow = snow ? '#93adc1' : '#333d54',
        ridge = snow ? '#b7c8d3' : '#47526c'
      triangle(low[i], mid[i], low[j], face(shadow))
      triangle(mid[i], mid[j], low[j], face(ridge))
      triangle(mid[i], high[i], mid[j], face(ridge))
      triangle(high[i], high[j], mid[j], face(shadow))
      triangle(high[i], tip, high[j], face(snow ? '#f3f4f0' : '#68738b'))
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  geo.computeVertexNormals()
  scene.add(
    new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        side: THREE.DoubleSide,
        roughness: 1,
      }),
    ),
  )
}

function towerTexture(random: () => number, accent: string) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 128, 256)
  grad.addColorStop(0, '#292b43')
  grad.addColorStop(1, '#111a2b')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 256)
  for (let y = 5; y < 251; y += 12)
    for (let x = 4; x < 125; x += 12) {
      ctx.fillStyle = random() > 0.46 ? (random() > 0.57 ? accent : '#91a8bd') : '#343a51'
      ctx.globalAlpha = 0.58 + random() * 0.35
      ctx.fillRect(x, y, 7, 5)
    }
  ctx.globalAlpha = 1
  ctx.fillStyle = accent
  ctx.fillRect(1, 0, 2, 256)
  ctx.fillRect(124, 0, 1, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function cityscape(scene: THREE.Scene, track: CoastTrack, boxes: SceneryBoxes, lights: SceneryBoxes) {
  const random = seeded(73523),
    all = [...track.mapPoints, ...track.shortcutPoints],
    obj = new THREE.Object3D()
  const color = ['#5cdedb', '#efa7a7', '#a896e5', '#e5c69a']
  const towers: THREE.Matrix4[][] = [[], [], [], []]
  const clearance = (x: number, z: number) => Math.min(...all.map((p) => Math.hypot(p.x - x, p.z - z)))
  for (let x = -325; x < 235; x += 22)
    for (let z = -247; z < 367; z += 24) {
      const cx = x + random() * 7,
        cz = z + random() * 7,
        w = 10 + random() * 10,
        d = 11 + random() * 10
      if (clearance(cx, cz) < Math.hypot(w, d) * 0.52 + 12.4) continue
      const h = 12 + random() ** 1.7 * 79,
        idx = Math.floor(random() * 4)
      obj.rotation.set(0, 0, 0)
      obj.position.set(cx, h / 2 - 7, cz)
      obj.scale.set(w, h, d)
      obj.updateMatrix()
      towers[idx].push(obj.matrix.clone())
      if (random() > 0.59) {
        boxes.box(new THREE.Vector3(cx, h - 5.8, cz), w * 0.63, 2.6, d * 0.68, '#575368')
        lights.box(new THREE.Vector3(cx, h - 6.7, cz), w + 0.27, 0.15, d + 0.27, color[idx])
      }
    }
  towers.forEach((poses, i) => {
    const mat = new THREE.MeshBasicMaterial({ map: towerTexture(random, color[i]) })
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, poses.length)
    poses.forEach((p, n) => mesh.setMatrixAt(n, p))
    scene.add(mesh)
  })
  // Cross streets pass above the racing deck on concrete piers.
  for (const fraction of [0.052, 0.514, 0.758]) {
    const s = track.length * fraction,
      f = track.sample(s),
      p = (o: number, y: number) =>
        f.position
          .clone()
          .addScaledVector(f.right, o)
          .addScaledVector(new THREE.Vector3(0, 1, 0), y)
    boxes.beam(p(-52, 8.3), p(52, 8.3), 9.6, 0.92, '#5b6076')
    for (const o of [-18, 18, -42, 42]) boxes.beam(p(o, -7), p(o, 8), 1.72, 1.48, '#62647a')
    for (const z of [-4.5, 4.5]) {
      const a = p(-52, 9).addScaledVector(f.tangent, z),
        b = p(52, 9).addScaledVector(f.tangent, z)
      lights.beam(a, b, 0.14, 0.17, '#87bedb')
    }
  }
  for (let i = 0; i < 2; i++) {
    const fraction = i === 0 ? 0.065 : 0.62,
      s = track.length * fraction,
      frame = track.sample(s),
      board = document.createElement('canvas')
    board.width = 512
    board.height = 120
    const ctx = board.getContext('2d')!
    ctx.fillStyle = i ? '#294651' : '#51384f'
    ctx.fillRect(0, 0, 512, 120)
    ctx.strokeStyle = i ? '#66e3db' : '#ff8ba7'
    ctx.lineWidth = 6
    ctx.strokeRect(4, 4, 504, 112)
    ctx.font = 'italic 900 62px Arial'
    ctx.fillStyle = ctx.strokeStyle
    ctx.textAlign = 'center'
    ctx.fillText(i ? 'METRO  07' : 'NOVA  CITY', 256, 82)
    const texture = new THREE.CanvasTexture(board)
    texture.colorSpace = THREE.SRGBColorSpace
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 3.05),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    )
    panel.position.copy(track.sample(s, -14).position)
    panel.position.y += 7
    panel.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z) + Math.PI + 0.34
    scene.add(panel)
  }
}

type VergeReach = (distance: number, side: number) => number

function terrainReach(track: CoastTrack): VergeReach {
  const count = Math.ceil(track.length / 3)
  const frames = Array.from({ length: count }, (_, i) => {
    const s = (i * track.length) / count
    return { ...track.sample(s), width: track.roadAt(s).outerWidth }
  })
  const limits = [-1, 1].map((side) =>
    frames.map((frame, i) => {
      let span = side > 0 ? 18 : 22
      for (let j = 0; j < count; j++) {
        const diff = Math.min(Math.abs(i - j), count - Math.abs(i - j))
        if (diff < 5) continue
        const dx = frames[j].position.x - frame.position.x,
          dz = frames[j].position.z - frame.position.z
        if (Math.abs(dx) > 45 || Math.abs(dz) > 45) continue
        const forward = Math.abs(dx * frame.tangent.x + dz * frame.tangent.z)
        if (forward > frames[j].width + 2) continue
        const toNeighbour = side * (dx * frame.right.x + dz * frame.right.z) - frame.width
        if (toNeighbour <= 0) continue
        span = Math.min(span, Math.max(0.3, toNeighbour - frames[j].width - 2.2))
      }
      return span
    }),
  )
  return (s, side) => {
    const p = (THREE.MathUtils.euclideanModulo(s, track.length) * count) / track.length,
      i = Math.floor(p) % count
    const table = limits[side > 0 ? 1 : 0]
    return THREE.MathUtils.lerp(table[i], table[(i + 1) % count], p - Math.floor(p))
  }
}

function forest(scene: THREE.Scene, track: CoastTrack, snow: boolean, lights: SceneryBoxes, reach: VergeReach) {
  const random = seeded(snow ? 7829 : 9823),
    obj = new THREE.Object3D()
  const trees: THREE.Matrix4[] = [],
    caps: THREE.Matrix4[] = [],
    trunks: THREE.Matrix4[] = [],
    rocks: THREE.Matrix4[] = []
  const add = (
    array: THREE.Matrix4[],
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rot: number,
  ) => {
    obj.position.set(x, y, z)
    obj.rotation.set(0, rot, 0)
    obj.scale.set(sx, sy, sz)
    obj.updateMatrix()
    array.push(obj.matrix.clone())
  }
  for (let s = 3; s < track.length; s += 5 + random() * 11) {
    if (track.isBridge(s)) continue
    const side = random() > 0.44 ? 1 : -1
    // Use the same shoulder cross-section as the ground ribbons below.
    const width = track.roadAt(s).outerWidth,
      dist = 1.8 + random() * 5.2
    if (dist + 1 > reach(s, side) * 0.62) continue
    const p = track.sample(s, side * (width + dist)).position
    p.y += side === 1 ? (dist / 11) * 4.3 - 0.24 : -(dist / 14) * 7 - 0.24
    if (track.mapPoints.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < width + 0.8)) continue
    const h = 4 + random() * 6,
      rot = random() * 6.28
    add(trunks, p.x, p.y + h * 0.21, p.z, 0.23, h * 0.48, 0.23, rot)
    for (let n = 0; n < 3; n++) {
      const l = h * (0.7 - n * 0.095),
        y = p.y + h * (0.42 + n * 0.218)
      add(trees, p.x, y, p.z, h * (0.27 - n * 0.047), l, h * (0.27 - n * 0.047), rot + n * 0.4)
      if (snow)
        add(
          caps,
          p.x,
          y + l * 0.18,
          p.z,
          h * (0.187 - n * 0.032),
          l * 0.65,
          h * (0.187 - n * 0.032),
          rot + n * 0.4,
        )
    }
    if (random() > 0.53)
      add(
        rocks,
        p.x + side * 1.7,
        p.y + 0.45,
        p.z + 1.2,
        1.6 + random(),
        1.1 + random() * 1.1,
        1.3 + random(),
        rot,
      )
  }
  const batch = (poses: THREE.Matrix4[], geo: THREE.BufferGeometry, c: number) => {
    if (!poses.length) {
      geo.dispose()
      return
    }
    const mesh = new THREE.InstancedMesh(
      geo,
      new THREE.MeshStandardMaterial({ color: c, flatShading: true }),
      poses.length,
    )
    poses.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.castShadow = true
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  batch(trunks, new THREE.BoxGeometry(), snow ? 0x6d7377 : 0x555363)
  batch(trees, new THREE.ConeGeometry(1, 1, 7), snow ? 0x416978 : 0x29494c)
  batch(caps, new THREE.ConeGeometry(1, 1, 7), 0xeaf3f2)
  batch(rocks, new THREE.DodecahedronGeometry(1, 0), snow ? 0xb6d4de : 0x586071)
  if (!snow)
    for (let i = 0; i < 850; i++) {
      const x = -285 + random() * 385,
        z = -143 + random() * 454
      if (track.mapPoints.some((p) => Math.hypot(p.x - x, p.z - z) < 23)) continue
      lights.box(
        new THREE.Vector3(x, -10.8 + random() * 1.8, z),
        0.8 + random() * 1.5,
        0.29,
        0.83,
        random() > 0.25 ? '#e3ab74' : '#a8c6d7',
      )
    }
}

export function buildThemeWorld(scene: THREE.Scene, track: CoastTrack) {
  const city = track.definition.id === 'city',
    snow = track.definition.id === 'glacier',
    L = track.length
  const boxes = new SceneryBoxes(),
    lights = new SceneryBoxes()
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(1750, 1750),
    new THREE.MeshStandardMaterial({ color: city ? 0x232939 : snow ? 0x769bb1 : 0x333d47, roughness: 0.95 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = city ? -7 : snow ? -18 : -12
  floor.receiveShadow = true
  scene.add(floor)
  const cliff = new THREE.MeshStandardMaterial({
    color: city ? 0x3f425b : snow ? 0x8daeba : 0x535860,
    flatShading: true,
  })
  const side = (s: number) => track.roadAt(s).outerWidth
  const deck = (s: number, h: number) => (track.isBridge(s) ? -22 - track.sample(s).position.y : h)
  if (!city) {
    const reach = terrainReach(track)
    const inner = (s: number) => reach(s, 1) * 0.62,
      outer = (s: number) => reach(s, -1) * 0.62
    const mat = new THREE.MeshStandardMaterial({ color: snow ? 0xe2eced : 0x706b67, flatShading: true })
    track.ribbon(
      scene,
      0,
      L,
      850,
      (s) => -side(s) - outer(s),
      (s) => -side(s),
      (s) => deck(s, -0.24 - outer(s) * 0.5),
      (s) => deck(s, -0.24),
      mat,
    )
    track.ribbon(
      scene,
      0,
      L,
      850,
      side,
      (s) => side(s) + inner(s),
      (s) => deck(s, -0.24),
      (s) => deck(s, -0.24 + inner(s) * (4.3 / 11)),
      mat,
    )
    track.ribbon(
      scene,
      0,
      L,
      850,
      (s) => -side(s) - reach(s, -1),
      (s) => -side(s) - outer(s),
      (s) => -21 - track.sample(s).position.y,
      (s) => deck(s, -0.24 - outer(s) * 0.5),
      cliff,
    )
    track.ribbon(
      scene,
      0,
      L,
      850,
      (s) => side(s) + inner(s),
      (s) => side(s) + reach(s, 1),
      (s) => deck(s, -0.24 + inner(s) * (4.3 / 11)),
      (s) => -21 - track.sample(s).position.y,
      cliff,
    )
    peaks(scene, track, snow)
    forest(scene, track, snow, lights, reach)
  } else {
    // Broken vertical light streaks stretch over damp asphalt toward the viewer.
    const damp = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {},
      vertexShader: `varying vec2 uvRoad;void main(){uvRoad=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 uvRoad;void main(){
        float x=uvRoad.x,s=uvRoad.y;float nearEdge=smoothstep(.11,.49,abs(x-.5));
        float broken=.5+.5*sin(s*.92+sin(s*.37)*1.24+sin(x*130.)*.88);
        float lit=pow(max(0.,cos(s*.235+sin(x*49.)*.22)),4.)*smoothstep(.39,.81,broken);
        vec3 hue=mix(vec3(.29,.64,.74),vec3(.78,.44,.65),smoothstep(.39,.60,x));
        gl_FragColor=vec4(hue,nearEdge*(.035+.21*lit));}`,
    })
    for (const short of [false, true]) {
      const a = short ? track.fork!.start : 0,
        b = short ? track.fork!.end : L
      const width = (d: number) => track.roadAt(d, short).halfWidth - 0.73
      track.ribbon(
        scene,
        a,
        b,
        Math.ceil((b - a) / 2),
        (s) => -width(s),
        width,
        () => (short ? 0.064 : 0.045),
        () => (short ? 0.064 : 0.045),
        damp,
        1,
        1,
        short,
      )
      for (const sign of [-1, 1]) {
        const w = (d: number) => sign * track.roadAt(d, short).outerWidth
        track.ribbon(
          scene,
          a,
          b,
          Math.ceil((b - a) / 3),
          (s) => w(s) - 0.07,
          (s) => w(s) + 0.07,
          () => -3.5,
          () => -0.02,
          cliff,
          1,
          12,
          short,
        )
      }
      for (let s = a + 18; s < b; s += 26) {
        const p = track.sample(s, 0, short).position,
          foot = p.clone()
        foot.y = -7
        p.y -= 0.27
        boxes.beam(foot, p, 1.35, 1.55, '#4a4e60')
      }
    }
    cityscape(scene, track, boxes, lights)
  }
  for (let s = 12; s < L; s += city ? 26 : 42) {
    if (track.isBridge(s)) continue
    const side = Math.floor(s / (city ? 26 : 42)) % 2 === 0 ? 1 : -1
    const frame = track.sample(s),
      o = side * (track.roadAt(s).outerWidth + 0.6)
    const base = track.sample(s, o).position,
      b = base.clone(),
      c = base.clone().addScaledVector(frame.right, -side * 1.55)
    b.y += 5.3
    c.y += 5.45
    boxes.beam(base, b, 0.17, 0.15, '#656e76')
    boxes.beam(b, c, 0.13, 0.15, '#707987')
    lights.box(
      c,
      0.68,
      0.12,
      0.42,
      city ? (side > 0 ? '#f1a5cb' : '#9bf5ed') : snow ? '#ffc879' : '#ffe2a1',
      Math.atan2(frame.tangent.x, frame.tangent.z),
    )
    if (city) {
      for (let k = 0; k < 3; k++) {
        const p = track.sample(s - 0.6 * k, side * (track.roadAt(s).halfWidth - 1.0 - 0.35 * k)).position
        p.y += 0.043
        lights.box(
          p,
          0.055,
          0.018,
          1.3 + k * 0.7,
          side > 0 ? '#94678c' : '#557f8e',
          Math.atan2(frame.tangent.x, frame.tangent.z),
        )
      }
    }
  }
  boxes.finish(scene)
  lights.finish(scene, true)
}
