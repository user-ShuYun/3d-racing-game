import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { createServer } from 'vite'
import { Euler, Group, Matrix4, Quaternion, Scene, Vector3 } from 'three'

let server, api, frames, courses, TrackPath
const storage = new Map()
const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
let blocked = false

before(async () => {
  server = await createServer({ configFile: false, logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  api = await server.ssrLoadModule('/src/challenge/ghost.ts')
  frames = await server.ssrLoadModule('/src/challenge/ghostFrames.ts')
  ;({ TRACKS: courses } = await server.ssrLoadModule('/src/track/tracks/index.ts'))
  ;({ TrackPath } = await server.ssrLoadModule('/src/track/TrackPath.ts'))
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => { if (blocked) throw Error('quota'); storage.set(key, value) },
  } })
})
beforeEach(() => { storage.clear(); blocked = false })
after(async () => {
  await server?.close()
  if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage)
  else delete globalThis.localStorage
})

function pose(x = 0, y = 0, z = 0, yaw = 0) {
  return { position: new Vector3(x, y, z), quaternion: new Quaternion().setFromEuler(new Euler(0, yaw, 0)) }
}
function result(time, extra = {}) {
  return { track: 'coast', mode: 'classic', difficulty: 'hard', place: 2,
    totalMs: Math.max(25000, time * 3), bestMs: time, laps: time ? 3 : 0, ...extra }
}
function lap(session, seconds, dx = 1) {
  session.begin(pose(), -1)
  const steps = Math.ceil(seconds * 60)
  for (let i = 1; i <= steps; i++) {
    const t = seconds * i / steps
    session.update(t, i === steps ? 1 : 0, i === steps ? seconds : 0, t * 10 - 1, pose(t * dx))
  }
  return session.bestThisRace
}

test('10 Hz sampling splits at exact sub-frame crossing, stores grid lead and flying laps independently', () => {
  const race = new api.GhostSession(new Scene(), 'coast', 'classic', null, false)
  race.begin(pose(), -0.6)
  const first = 2.346, second = 1.457
  let grid
  for (let i = 1; i <= 232; i++) {
    const t = i / 60, laps = t >= first + second ? 2 : t >= first ? 1 : 0
    race.update(t, laps, laps === 2 ? second : first, 2 * t - .6, pose(3 * t, t, -t, t * .9))
    if (laps === 1) grid = race.bestThisRace
  }
  assert.equal(grid.durationMs, 2346)
  assert.equal(grid.lineMs, 300)
  assert.equal(grid.start, 'grid')
  const standing = frames.unpackFrames(grid)
  assert.deepEqual(standing.map(f => f.time), [...Array.from({length:24}, (_,i)=>i*100),2346])
  const flying = race.bestThisRace, run = frames.unpackFrames(flying)
  assert.equal(flying.start, 'flying')
  assert.equal(flying.durationMs, 1457)
  assert.equal(flying.lineMs, 0)
  assert(standing.at(-1).position.distanceTo(run[0].position) < .001)
  assert(run[0].position.distanceTo(pose(3*first, first, -first).position) < .045)
  assert(run.at(-1).quaternion.angleTo(pose(0,0,0,(first+second)*.9).quaternion) < .02)
  assert.deepEqual(api.loadLocalGhost('coast','classic'), flying)
  race.dispose()
})

test('reset is a cut, residual fractional samples are preserved, and display can pause', () => {
  const race = new api.GhostSession(new Scene(), 'coast', 'classic')
  race.begin(pose(1), -1)
  race.update(.214, 0, 0, 2, pose(2))
  race.markReset()
  race.update(.236, 0, 0, 2, pose(83,2,50, 3.07))
  race.update(.55, 1, .55, 5, pose(84,2,50, -3.09))
  const tape = frames.unpackFrames(race.bestThisRace)
  const target = pose()
  frames.poseAt(tape, 231, target); assert(Math.abs(target.position.x - 2) < .04)
  frames.poseAt(tape, 236, target); assert(Math.abs(target.position.x - 83) < .04)
  frames.poseAt(tape, 345, target); assert(target.quaternion.angleTo(pose(0,0,0,Math.PI).quaternion) < .13)
  const scene = new Scene(), play = new api.GhostSession(scene, 'coast', 'classic')
  play.begin(pose(), -1)
  play.update(.11, 0, 0, -.5, pose())
  const model = scene.children[0], before = model.position.clone()
  play.update(.11, 0, 0, 99, pose(98))
  assert(model.position.equals(before))
  play.enabled = false; assert.equal(model.visible, false)
  play.dispose(); race.dispose()
  assert.equal(scene.children.length, 0)
})

test('city shortcut, bank, jump, pitch and spin are replayed from actual world transforms', () => {
  for (const trackId of ['city', 'glacier']) {
    const track = new TrackPath(courses.find(c=>c.id===trackId)), scene = new Scene()
    const session = new api.GhostSession(scene, trackId, 'items', null, false)
    const root = new Group(), parent = new Group(), side = new Vector3(), basis = new Matrix4()
    parent.position.set(3,2,-5); parent.rotation.y = .21; parent.add(root); scene.add(parent)
    const where = t => {
      const d = t/40*track.length, shortcut = !!track.fork && d>=track.fork.start && d<=track.fork.end
      const path = track.sample(d, .5, shortcut)
      root.position.copy(path.position)
      root.position.y += 3.4*Math.max(0, Math.sin(t*1.5))
      root.quaternion.setFromRotationMatrix(basis.makeBasis(side.crossVectors(path.normal,path.tangent),path.normal,path.tangent))
      root.rotateY(Math.sin(t*2)*.65)
      root.rotateX(.15*Math.cos(t*1.5))
      return d
    }
    where(0); session.begin(root, 0)
    for(let i=1;i<=2400;i++) {
      const t=i/60
      session.update(t, i===2400?1:0, 40, where(t), root)
    }
    const tape=frames.unpackFrames(session.bestThisRace)
    assert.equal(tape.length,401)
    for(let i=0;i<=400;i++){
      where(i/10)
      assert(tape[i].position.distanceTo(root.getWorldPosition(new Vector3()))<.036)
      assert(tape[i].quaternion.angleTo(root.getWorldQuaternion(new Quaternion()))<.025)
    }
    session.dispose()
  }
})

test('a flying rival waits for the standing car to reach the line and a grid rival skips its launch on flying laps', () => {
  const recorder=new api.GhostSession(new Scene(),'coast','classic')
  recorder.begin(pose(),-1)
  recorder.update(.25,0,0,1,pose(.25))
  recorder.update(2,1,2,20,pose(2))
  const grid=recorder.bestThisRace
  recorder.update(3,2,1,30,pose(3))
  const flying=recorder.bestThisRace
  const sf=new Scene(), sg=new Scene()
  const a=new api.GhostSession(sf,'coast','classic',{result:result(1000),ghost:flying})
  a.begin(pose(),-2);a.update(.2,0,0,-1,pose())
  assert.equal(sf.children[0].visible,false)
  a.update(.4,0,0,1,pose())
  assert.equal(sf.children[0].visible,true)
  assert(Math.abs(sf.children[0].position.x-2.10)<.04)
  const b=new api.GhostSession(sg,'coast','classic',{result:result(2000),ghost:grid})
  b.begin(pose(),-2);b.update(.5,0,0,3,pose(.5))
  b.update(2.5,1,2.5,30,pose(2.5))
  assert(Math.abs(sg.children[0].position.x-.125)<.035)
  for(const s of [a,b,recorder])s.dispose()
})

test('a shared result transfers its actual ghost across empty storage, survives paste and rejects corruption', () => {
  const session = new api.GhostSession(new Scene(),'coast','classic')
  const own=lap(session, 42.634, 2), summary=result(42634,{ name:'海岸车手', color:'#e6d9ba', stats:{hits:2,blocks:1,crates:3,jumps:4} })
  const code=api.encodeChallenge(summary,own)
  assert(code.length<10000)
  storage.clear()
  for(const text of [code,'与我比一圈！\n'+code+'\n成绩见上方', 'https://example.invalid/#challenge='+code]){
    const challenge=api.decodeChallenge(text)
    assert.deepEqual(challenge.result,summary);assert.deepEqual(challenge.ghost,own)
    assert(Object.isFrozen(challenge.result) && Object.isFrozen(challenge.ghost))
  }
  const pieces=code.split('.')
  assert.throws(()=>api.decodeChallenge(pieces[0]+'.'+pieces[1].slice(0,12)+'x'+pieces[1].slice(13)+'.'+pieces[2]))
  assert.throws(()=>api.decodeChallenge('x'.repeat(200000)))
  assert.throws(()=>api.decodeChallenge('APEX1.YWJj.00000000'))
  assert.throws(()=>api.encodeChallenge(result(20),own))
  assert.throws(()=>api.encodeChallenge({...summary,track:'mountain'},own))
  assert.throws(()=>api.encodeChallenge({...summary,mode:'chaos'},own))
  assert.throws(()=>api.encodeChallenge(result(42,{place:9})))
  const chaos=result(0,{mode:'chaos',place:7,totalMs:25000})
  assert.deepEqual(api.decodeChallenge(api.encodeChallenge(chaos)),{result:chaos,ghost:null})
  session.dispose()
})

test('target selection isolates imported laps, and denied or corrupt storage leaves recording usable', () => {
  const scene=new Scene(), local=new api.GhostSession(scene,'coast','classic')
  const own=lap(local,2)
  const ownerData=new Map(storage)
  storage.clear()
  const rivalSession=new api.GhostSession(scene,'coast','classic')
  const remote=lap(rivalSession,1.5,8)
  const imported=api.decodeChallenge(api.encodeChallenge(result(1500),remote))
  storage.clear()
  for(const [k,v] of ownerData)storage.set(k,v)
  const race=new api.GhostSession(scene,'coast','classic',imported)
  assert.deepEqual(race.targetLap,remote)
  assert.deepEqual(api.loadLocalGhost('coast','classic'),own)
  assert.equal(api.loadLocalGhost('city','classic'),null)
  assert.equal(api.loadLocalGhost('coast','chaos'),null)
  assert.equal(lap(race,2.3).durationMs,2300)
  assert.deepEqual(api.loadLocalGhost('coast','classic'),own)
  blocked=true
  const personal=lap(race,1.2)
  assert.equal(personal.durationMs,1200)
  assert.equal(race.targetLap.durationMs,1500)
  assert.equal(api.loadLocalGhost('coast','classic').durationMs,2000)
  assert.equal(api.decodeChallenge(api.encodeChallenge(result(1200),personal)).ghost.durationMs,1200)
  for(const k of storage.keys())storage.set(k,'broken')
  assert.equal(api.loadLocalGhost('coast','classic'),null)
  for(const s of [local,rivalSession,race])s.dispose()
})
