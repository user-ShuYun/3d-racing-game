import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { Group, Quaternion, Vector3 } from 'three'
import { createServer } from 'vite'

let server, FinishReplay
before(async () => {
  server = await createServer({ configFile: false, logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  ;({ FinishReplay } = await server.ssrLoadModule('/src/core/FinishReplay.ts'))
})
after(async () => { await server?.close() })
const field = () => Array.from({ length: 7 }, () => ({ root: new Group() }))

test('long race wraps a bounded buffer and replays all seven real trajectories over the last 1.5 seconds', () => {
  const cars = field(), replay = new FinishReplay(cars)
  const up = new Vector3(0, 1, 0)
  for (let i = 0; i <= 2400; i++) {
    const t = i / 240
    cars.forEach(({root}, j) => {
      root.position.set(2*t+j, t*.1, -t*(j+1))
      root.quaternion.setFromAxisAngle(up, t*1.6+j*.2)
      root.visible = j !== 5 || t < 9.25
    })
    replay.record(t, i === 2400)
  }
  assert.equal(replay.duration, 1.5)
  for (const progress of [0,.31,.5,.73,1,.2]) {
    replay.play(progress)
    const t = 8.5+1.5*progress
    cars.forEach(({root}, j)=>{
      assert(root.position.distanceTo(new Vector3(2*t+j,t*.1,-t*(j+1)))<.00002)
      assert(root.quaternion.angleTo(new Quaternion().setFromAxisAngle(up,t*1.6+j*.2))<.001)
      if(j===5 && Math.abs(t-9.25)>.04)assert.equal(root.visible,t<9.25)
    })
  }
})

test('finishing an elimination shows the player, preserves eliminated rivals, and repeated play cannot mutate the tape', () => {
  const cars=field(),replay=new FinishReplay(cars)
  cars[0].root.position.x=1
  replay.record(4)
  cars[0].root.position.x=3
  cars[0].root.visible=false
  cars[2].root.visible=false
  replay.record(4.15,true)
  for(let i=0;i<3;i++){
    replay.play(0);assert.equal(cars[0].root.position.x,1);assert.equal(cars[2].root.visible,true)
    replay.play(1);assert.equal(cars[0].root.position.x,3);assert.equal(cars[0].root.visible,true);assert.equal(cars[2].root.visible,false)
  }
  replay.clear();assert.equal(replay.duration,0)
  cars[0].root.position.x=7;replay.play(0);assert.equal(cars[0].root.position.x,7)
})

test('recovery teleports are discrete, shortest-arc rotations interpolate and restart clears old racing time', () => {
  const cars=field(), replay=new FinishReplay(cars)
  const up=new Vector3(0,1,0)
  cars[1].root.quaternion.setFromAxisAngle(up,Math.PI-.1)
  replay.record(15)
  cars[0].root.position.x=80
  cars[1].root.quaternion.setFromAxisAngle(up,-Math.PI+.1)
  replay.record(15.1)
  replay.play(.5);assert.equal(cars[0].root.position.x,0)
  assert(cars[1].root.quaternion.angleTo(new Quaternion().setFromAxisAngle(up,Math.PI))<.001)
  replay.play(1);assert.equal(cars[0].root.position.x,80)
  cars[0].root.position.x=0;replay.record(0);assert.equal(replay.duration,0)
  cars[0].root.position.x=1;replay.record(.01,true)
  assert.equal(replay.duration,.01)
  replay.play(.5);assert.equal(cars[0].root.position.x,.5)
})
