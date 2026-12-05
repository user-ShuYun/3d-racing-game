import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, tracks, TrackPath, RaceSimulation, Elimination
const neutral = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
  nitro: false,
}
const dt = 1 / 60
before(async () => {
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    logLevel: 'error',
  })
  ;({ TRACKS: tracks } = await server.ssrLoadModule('/src/track/tracks/index.ts'))
  ;({ TrackPath } = await server.ssrLoadModule('/src/track/TrackPath.ts'))
  ;({ RaceSimulation } = await server.ssrLoadModule('/src/physics/RaceSimulation.ts'))
  ;({ Elimination } = await server.ssrLoadModule('/src/modes/Elimination.ts'))
})
after(async () => {
  await server?.close()
})

test('survival mode eliminates once per 25 racing seconds and awards finishing place', () => {
  const sim = new RaceSimulation(new TrackPath(tracks[0])),
    rule = new Elimination()
  sim.reset('normal', true)
  sim.cars.forEach((c) => {
    c.distance = 100 - c.id * 8
  })
  for (let round = 1; round < 7; round++) {
    assert.equal(rule.tick(round * 25 - 0.01, sim.cars), undefined)
    const event = rule.tick(round * 25, sim.cars)
    assert.equal(event.survivors, 7 - round)
    assert.equal(event.car.id, 7 - round)
    assert.equal(rule.tick(round * 25, sim.cars), undefined)
  }
  assert.equal(rule.result, 1)
  sim.reset('normal', true)
  sim.cars[0].distance = -500
  const loss = new Elimination()
  assert.equal(loss.tick(25, sim.cars).car.id, 0)
  assert.equal(loss.result, 7)
})

test('all four surfaces close continuously and align vehicles on a banked orthogonal frame', () => {
  assert.equal(tracks.length, 4)
  for (const definition of tracks) {
    const path = new TrackPath(definition)
    assert.ok(path.sample(-0.01).position.distanceTo(path.sample(path.length + 0.01).position) < 0.04)
    for (let d = 0; d < path.length; d += 4) {
      const { position, normal, right, tangent } = path.sample(d)
      const road = path.roadAt(d)
      assert.ok(road.outerWidth >= road.halfWidth)
      assert.ok(Math.abs(normal.length() - 1) < 1e-5 && normal.y > 0.75)
      assert.ok(Math.abs(normal.dot(tangent)) < 1e-5 && Math.abs(right.dot(tangent)) < 1e-5)
      assert.ok(path.sample(d, 1).position.sub(position).distanceTo(right) < 1e-5)
    }
    if (definition.id === 'city') {
      const { start, end, length } = path.fork
      assert.ok(length < end - start)
      assert.ok(path.sample(start, 0, true).position.distanceTo(path.sample(start).position) < 0.01)
      assert.ok(path.sample(end, 0, true).position.distanceTo(path.sample(end).position) < 0.01)
      assert.equal(path.shortcutState(start + 1, 2.3, false), true)
      assert.equal(path.shortcutState(end + 1, 2.3, true), false)
    }
  }
})

test('reverse crossings, recovery, and re-crossing a timing line cannot add a lap', () => {
  for (const definition of tracks) {
    const path = new TrackPath(definition),
      sim = new RaceSimulation(path)
    const p = sim.cars[0]
    p.distance = path.length - 0.15
    p.speed = 25
    sim.step(dt, neutral)
    assert.equal(p.laps, 0)
    const start = p.distance
    sim.resetPlayer((d, o) => d <= start - 6 && o > 0)
    assert.ok(p.distance <= start - 6 && p.offset > 0)
    assert.equal(p.invulnerable, 1.5)
    p.distance = 0.05
    p.speed = -10
    sim.step(dt, neutral)
    assert.equal(p.laps, 0)
    assert.equal(sim.impactCar(p, 1.5), false)
  }
})

test('all six opponents finish three laps on every course within road limits', () => {
  for (const definition of tracks) {
    const path = new TrackPath(definition),
      sim = new RaceSimulation(path)
    sim.reset('hard')
    let frames = 0
    while (frames++ < 60 * 320 && sim.cars.slice(1).some((c) => !c.finished)) {
      sim.step(dt, neutral)
      if (frames % 60 === 0)
        for (const c of sim.cars) {
          assert.ok(Number.isFinite(c.distance) && Number.isFinite(c.speed))
          if (!c.finished)
            assert.ok(Math.abs(c.offset) < path.roadAt(c.distance, c.shortcut).outerWidth + 0.01)
        }
    }
    assert.ok(
      sim.cars.slice(1).every((c) => c.laps === 3 && c.finishedAt > 0),
      definition.name,
    )
    assert.equal(sim.cars[0].laps, 0)
  }
})
