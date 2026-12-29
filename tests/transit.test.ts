import test from 'node:test'
import assert from 'node:assert/strict'
import {
  distance,
  init,
  keyFor,
  near,
  point,
  step,
  ticket,
  timing,
  validPair,
  cutHeight,
  departure,
  random,
} from '../src/transit.ts'
import { locate, makeSkin, sampleSurface } from '../src/avatar.ts'
import { createFlight, isBusy } from '../src/flight.ts'
import { styles, nextStyle } from '../src/effects/styles.ts'
import { scanAt } from '../src/effects/hologram.ts'
import * as T from 'three'

test('placement keys, reach and finite bounded routes', () => {
  assert.notEqual(keyFor('x'), keyFor('y'))
  assert.equal(distance([0, 0, 0], [3, 4, 0]), 5)
  assert(near([0, 0, 0], [1, 0, 0]))
  assert(!near([0, 1, 0], [0, 0, 0]))
  assert(!point([0, 1, NaN]))
  for (const [d, ok] of [
    [0, false],
    [1.9, false],
    [2, true],
    [100, true],
    [101, false],
    [Infinity, false],
  ] as const)
    assert.equal(validPair([0, 0, 0], [d, 0, 0]), ok)
})
test('remote packets are bounded; no destination or avatar ID used from network', () => {
  assert(ticket({ kind: 'begin', seed: 0, side: 'B' }))
  assert(ticket({ kind: 'begin', seed: 3, side: 'A', style: 'night' }))
  for (const style of ['constructor', '__proto__', 'invalid', {}, 0, null])
    assert(!ticket({ kind: 'begin', seed: 3, side: 'A', style }))
  for (const x of [
    null,
    { kind: 'begin', side: 'C', seed: 1 },
    { kind: 'jump', side: 'A', seed: 0 },
    { kind: 'stop', side: 'A', seed: -1 },
  ])
    assert(!ticket(x))
})
test('a failing visual cannot take control of the jump or lock the next flight', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera()
  let cleaned = 0
  const f = createFlight(
    scene,
    { id: 'me', feet: [0, 0, 0], height: 1.65, first: true, local: true },
    [0, 0, 0],
    [4, 0, 0],
    { kind: 'begin', seed: 1, side: 'A', style: 'night' },
    0,
    true,
    (ctx) => {
      assert.equal(ctx.style, styles.night)
      return {
        frame() {
          throw Error('unavailable')
        },
        dispose() {
          cleaned++
        },
      }
    },
  )
  const start = performance.now()
  assert(isBusy(scene, 'me'))
  assert.equal(f.frame(start + 20, [0, 0, 0], true, camera), 'play')
  assert.equal(cleaned, 1)
  assert.equal(f.frame(start + 1110, [0, 0, 0], true, camera), 'jump')
  assert.equal(f.frame(start + 1160, [4, 0, 0], true, camera), 'play')
  assert.equal(f.frame(start + 2300, [4, 0, 0], true, camera), 'stop')
  f.dispose()
  assert(!isBusy(scene, 'me'))
  assert.equal(cleaned, 1)
})
test('local jumps only once, long route capped', () => {
  const t = timing(99),
    s = init()
  assert(t.end < 4)
  const actions = Array.from({ length: 230 }, (_, i) =>
    step(s, i / 60, t, true, i / 60 <= t.jump + 0.02, i / 60 > t.jump + 0.02),
  )
  assert.equal(actions.filter((x) => x === 'jump').length, 1)
  assert.equal(actions.at(-1), 'stop')
})
test('off skips visual setup and jumps on the first frame, still only once', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera()
  let visuals = 0
  assert.equal(nextStyle('sakura'), 'night')
  assert.equal(nextStyle('night'), 'off')
  assert.equal(nextStyle('off'), 'hologram')
  assert.equal(nextStyle('hologram'), 'lightning')
  assert.equal(nextStyle('lightning'), 'shadow')
  assert.equal(nextStyle('shadow'), 'sakura')
  const f = createFlight(
    scene,
    { id: 'me', feet: [0, 0, 0], height: 1.65, first: true, local: true },
    [0, 0, 0],
    [4, 0, 0],
    { kind: 'begin', seed: 1, side: 'A', style: 'off' },
    0,
    true,
    () => {
      visuals++
      return { frame() {}, dispose() {} }
    },
  )
  const start = performance.now()
  assert.equal(f.frame(start + 16, [0, 0, 0], true, camera), 'jump')
  assert.equal(f.frame(start + 32, [4, 0, 0], true, camera), 'play')
  assert.equal(f.frame(start + 250, [4, 0, 0], true, camera), 'stop')
  assert.equal(visuals, 0)
  f.dispose()
})
test('leaving the source or resuming a suspended tab does not teleport', () => {
  assert.equal(step(init(), 0.6, timing(4), true, false, false), 'cancel')
  assert.equal(step(init(), 1.8, timing(4), true, true, false), 'cancel')
  assert.equal(step(init(), 5, timing(4), true, true, false), 'stop')
})
test('observer never moves, waits for the position packet then rebuilds', () => {
  const t = timing(4),
    s = init()
  for (const n of [0, 1.1, 1.3, 1.7]) assert.equal(step(s, n, t, false, true, false), 'play')
  assert(Math.abs(s.lag - 0.4) < 1e-6)
  assert.equal(step(s, 1.75, t, false, false, true), 'play')
  assert.equal(step(s, 2.7, t, false, false, true), 'stop')
  assert(!s.sent)
})
test('teleport without arrival cancels, no retry', () => {
  const t = timing(4),
    s = init()
  assert.equal(step(s, 1.1, t, true, true, false), 'jump')
  assert.equal(step(s, 2.1, t, true, true, false), 'cancel')
})
test('surface threshold and shader cut match', () => {
  for (const y of [0.01, 0.5, 1.5, 1.8]) assert(Math.abs(cutHeight(departure(y, 1.8), 1.8) - y) < 1e-6)
})
test('both scans rise, switch the visible half and hide the avatar until arrival', () => {
  for (const height of [0.35, 1.86, 5]) {
    const plan = timing(12, 'hologram')
    for (const arrived of [false, true]) {
      let previous = -1
      for (let i = 0; i < 95; i++) {
        const scan = scanAt((arrived ? plan.rebuild : 0.17) + i / 100, arrived, plan, height)
        assert(scan.y > previous)
        assert.equal(scan.side, arrived ? 'reveal' : 'erase')
        assert.equal(scan.level, scan.y)
        previous = scan.y
      }
      assert(previous > height)
    }
    assert.equal(scanAt(plan.jump, false, plan, height).level, 1000)
    assert.equal(scanAt(plan.rebuild, false, plan, height).level, 1000)
    assert(scanAt(plan.rebuild, true, plan, height).level < 0.03)
  }
})
test('the scan never erases the completed body during the final color fade', () => {
  const plan = timing(4, 'hologram')
  for (const height of [0.4, 1.7, 3.5]) {
    for (const rate of [24, 30, 60, 90]) {
      for (let frame = 0; frame / rate < 0.22; frame++) {
        const scan = scanAt(plan.end - 0.22 + frame / rate, true, plan, height)
        assert.equal(scan.side, 'reveal')
        assert(scan.level > height, 'the revealed half-space must include the head')
      }
    }
  }
})
test('no effect appears at world zero on the frame that creates a flight', () => {
  for (const style of ['sakura', 'night', 'lightning', 'hologram', 'shadow'] as const) {
    const scene = new T.Scene()
    const flight = createFlight(
      scene,
      { id: 'me', feet: [3, 1, 0], height: 1.8, first: false, local: true },
      [3, 1, 0], [7, 1, 0],
      { kind: 'begin', seed: 33, side: 'A', style }, 0, false,
    )
    const visible: T.Mesh[] = []
    scene.traverseVisible(o => {if (o instanceof T.Mesh) visible.push(o)})
    assert.equal(visible.length, 0, style)
    flight.dispose()
    assert.equal(scene.children.length, 0)
  }
})
test('delayed arrival starts at the floor and never calls teleport on the viewer', () => {
  const s = init(),
    plan = timing(3, 'hologram')
  assert.equal(step(s, 1.6, plan, false, true, false), 'play')
  assert.equal(step(s, 1.84, plan, false, false, true), 'play')
  assert.equal(1.84 - s.lag, plan.rebuild)
  assert.equal(s.sent, false)
})
test('energy effects restore the original skin, detach the ring and release the player after a jump', (t) => {
  // Geometry setup time must not advance this deterministic 60 Hz simulation.
  t.mock.method(performance, 'now', () => 0)
  for (const style of ['hologram', 'lightning', 'shadow'] as const) {
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera()
    const { mesh, root } = model(scene)
    const material = mesh.material,
      before = scene.onBeforeRender,
      after = scene.onAfterRender
    const plan = timing(4, style)
    const msg = { kind: 'begin', seed: 26, side: 'A', style } as const
    assert(ticket(msg))
    const f = createFlight(
      scene,
      { id: 'me', feet: [0, 0, 0], height: 1.7, first: false, local: true },
      [0, 0, 0],
      [4, 0, 0],
      msg,
      0,
    )
    const start = performance.now()
    let jumped = false,
      jumps = 0
    for (let i = 1; i <= Math.ceil(60 * plan.end) + 2; i++) {
      const action = f.frame(start + (i * 1000) / 60, jumped ? [4, 0, 0] : [0, 0, 0], false, camera)
      if (action === 'stop') break
      Reflect.apply(scene.onBeforeRender, scene, [])
      if (i === 16) assert.notEqual(mesh.material, material)
      Reflect.apply(scene.onAfterRender, scene, [])
      assert.equal(mesh.material, material)
      if (action === 'jump') {
        jumps++
        jumped = true
        root.position.x = 4
        scene.updateMatrixWorld(true)
      }
    }
    assert.equal(jumps, 1)
    assert(scene.getObjectByName(style + '-stream')?.userData.surface)
    f.dispose()
    assert.equal(scene.children.length, 1)
    assert.equal(scene.onBeforeRender, before)
    assert.equal(scene.onAfterRender, after)
    assert(!isBusy(scene, 'me'))
  }
})
function model(scene: T.Scene, id?: string) {
  const root = new T.Group()
  scene.add(root)
  const hips = new T.Bone(),
    head = new T.Bone()
  hips.name = 'J_Bip_C_Hips'
  head.name = 'J_Bip_C_Head'
  hips.position.y = 0.85
  hips.add(head)
  const geo = new T.BoxGeometry(0.42, 0.7, 0.3)
  const count = geo.attributes.position.count
  geo.setAttribute(
    'skinWeight',
    new T.Float32BufferAttribute(
      Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : 1)),
      4,
    ),
  )
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(count * 4), 4))
  const mesh = new T.SkinnedMesh(geo, new T.MeshBasicMaterial())
  mesh.add(hips)
  mesh.bind(new T.Skeleton([hips, head]))
  root.add(mesh)
  if (id) {
    const marker = new T.Object3D()
    marker.userData = { id: 'remote-player-' + id, onInteract() {} }
    root.add(marker)
  }
  scene.updateMatrixWorld(true)
  return { mesh, hips, root }
}
// An observer can receive B while the renderer is still interpolating A -> B.
// In the recording two consecutive 30 Hz frames showed the original avatar.
for (const style of ['sakura', 'night', 'hologram', 'lightning', 'shadow'] as const) {
  test(style + ' hides the selected avatar throughout the two interpolated frames', (t) => {
    t.mock.method(performance, 'now', () => 0)
    const scene = new T.Scene(), camera = new T.PerspectiveCamera()
    const { root, mesh } = model(scene, 'traveller')
    const original = mesh.material
    const spectator = model(scene, 'spectator')
    spectator.mesh.material = original
    spectator.root.position.x = 2
    const plan = timing(4, style)
    const f = createFlight(
      scene, { id: 'traveller', feet: [0, 0, 0], height: 1.7, first: false, local: false },
      [0, 0, 0], [4, 0, 0], { kind: 'begin', seed: 7, side: 'A', style }, 0,
    )
    const draw = (time: number, reported: number, rendered: number) => {
      root.position.x = rendered
      scene.updateMatrixWorld(true)
      assert.equal(f.frame(time * 1000, [reported, 0, 0], false, camera), 'play')
      Reflect.apply(scene.onBeforeRender, scene, [])
      const visible = mesh.material.visible
      const raw = mesh.material === original
      assert.equal(spectator.mesh.material, original)
      assert.equal(original.visible, true)
      Reflect.apply(scene.onAfterRender, scene, [])
      assert.equal(mesh.material, original)
      return { visible, raw }
    }
    try {
      draw(0.01, 0, 0)
      draw(0.04, 0, 0)
      assert.deepEqual(draw(plan.jump - 0.1, 0, 0), { visible: true, raw: false })
      const crossing = [1, 2].map(i => draw(plan.jump + i / 30, 4, 4 * i / 3))
      assert.equal(crossing.filter(frame => frame.raw).length, 0, 'normal skin leaked')
      assert(crossing.every(frame => !frame.visible))
      assert.deepEqual(draw(plan.rebuild + 0.1, 4, 4), { visible: true, raw: false })
      assert.deepEqual(draw(plan.end - 0.01, 4, 4), { visible: true, raw: true })
    } finally {
      f.dispose()
    }
    assert.equal(mesh.material, original)
    assert(!isBusy(scene, 'traveller'))
  })
}

test('early or late movement, vertical interpolation and cancelled flights keep the swap bounded', (t) => {
  t.mock.method(performance, 'now', () => 0)
  const scene = new T.Scene(), camera = new T.PerspectiveCamera()
  const { mesh, root } = model(scene, 'r')
  const original = mesh.material
  const before = scene.onBeforeRender
  const plan = timing(6, 'lightning')
  for (const early of [true, false]) {
    const f = createFlight(
      scene, { id: 'r', feet: [0, 0, 0], height: 1.7, first: false, local: false },
      [0, 0, 0], [0, 6, 0], { kind: 'begin', seed: 8, side: 'A', style: 'lightning' }, 0,
    )
    const check = (time: number, y: number, rendered: number) => {
      root.position.y = rendered
      scene.updateMatrixWorld(true)
      assert.equal(f.frame(time * 1000, [0, y, 0], false, camera), 'play')
      Reflect.apply(scene.onBeforeRender, scene, [])
      assert.equal(mesh.material.visible, false)
      Reflect.apply(scene.onAfterRender, scene, [])
      assert.equal(mesh.material, original)
    }
    if (early) {
      check(plan.jump - 0.08, 3, 3)
      check(plan.jump, 6, 4.5)
      check(plan.rebuild + 0.05, 6, 3)
    } else {
      check(plan.jump, 0, 0)
      check(plan.rebuild + 0.45, 0, 3)
    }
    Reflect.apply(scene.onBeforeRender, scene, [])
    assert.equal(mesh.material.visible, false)
    f.dispose()
    assert.equal(mesh.material, original)
    assert.equal(scene.onBeforeRender, before)
    root.position.y = 0
    scene.updateMatrixWorld(true)
  }
})

test('a changed remote identity cannot be concealed, even during the handoff', () => {
  const scene = new T.Scene(), foot = new T.Vector3()
  const { mesh } = model(scene, 'r')
  const original = mesh.material
  const target = locate(scene, 'r', false, foot, 1.7)!
  const fx = makeSkin(scene, target, 'r', 1.7, 0xff87b2, { hidden: true })
  target.marker!.userData.id = 'remote-player-another'
  Reflect.apply(scene.onBeforeRender, scene, [])
  assert.equal(mesh.material, original)
  Reflect.apply(scene.onAfterRender, scene, [])
  fx.dispose()
})

test('reject ambiguous actor, isolate marker, sample the posed surface', () => {
  const scene = new T.Scene(),
    foot = new T.Vector3()
  model(scene)
  const r = model(scene, 'r')
  assert(locate(scene, 'me', true, foot, 1.6))
  assert(!locate(scene, 'absent', false, foot, 1.6))
  const a = locate(scene, 'r', false, foot, 1.6)!
  assert.deepEqual(a.meshes, [r.mesh])
  r.hips.position.x = 0.3
  scene.updateMatrixWorld(true)
  const points = sampleSurface(a.meshes, foot, 1.6, 300, random(6))
  assert.equal(points.length, 300)
  assert(points.every((p) => p.x > 0.08))
  model(scene, 'r')
  model(scene)
  assert(!locate(scene, 'r', false, foot, 1.6))
  assert(!locate(scene, 'me', true, foot, 1.6))
})
test('include rigid hair and low hips but leave an attached interactive prop alone', () => {
  const scene = new T.Scene(),
    foot = new T.Vector3()
  const { hips } = model(scene)
  hips.position.y = 0.03
  const hair = new T.Mesh(new T.BoxGeometry()),
    prop = new T.Mesh(new T.BoxGeometry())
  prop.userData.onInteract = () => {}
  hips.children[0].add(hair, prop)
  const target = locate(scene, 'me', true, foot, 1.85)!
  assert(target.meshes.includes(hair))
  assert(!target.meshes.includes(prop))
})
test('the first tint preserves transparency, sidedness and depth on lit accessories', () => {
  const scene = new T.Scene()
  const foot = new T.Vector3()
  const { mesh } = model(scene)
  const hair = new T.Mesh(new T.SphereGeometry(0.2), new T.MeshStandardMaterial({
    transparent: true, depthWrite: false, opacity: 0.3, roughness: 0.6, side: T.FrontSide,
  }))
  mesh.skeleton.bones[1].add(hair)
  const original = hair.material
  const target = locate(scene, 'me', true, foot, 1.6)!
  const fx = makeSkin(scene, target, 'me', 1.6)
  fx.update(0.1601, foot, true)
  Reflect.apply(scene.onBeforeRender, scene, [])
  assert.notEqual(hair.material, original)
  assert(hair.material instanceof T.MeshStandardMaterial)
  for (const key of ['opacity', 'transparent', 'depthWrite', 'side', 'alphaTest', 'roughness'] as const) {
    assert.equal(hair.material[key], original[key])
  }
  Reflect.apply(scene.onAfterRender, scene, [])
  assert.equal(hair.material, original)
  fx.dispose()
})
test('restore material after nested renders, thrown render and unmount; preserve third-party replacements', async () => {
  const scene = new T.Scene(),
    foot = new T.Vector3()
  const { mesh } = model(scene)
  const t = locate(scene, 'me', true, foot, 1.6)!
  const original = mesh.material,
    before = scene.onBeforeRender
  const fx = makeSkin(scene, t, 'me', 1.6)
  const enter = () => Reflect.apply(scene.onBeforeRender, scene, [])
  const exit = () => Reflect.apply(scene.onAfterRender, scene, [])
  fx.update(0.65, foot, false)
  for (let i = 0; i < 100; i++) {
    enter()
    enter()
    exit()
    assert.notEqual(mesh.material, original)
    exit()
    assert.equal(mesh.material, original)
  }
  enter()
  await Promise.resolve()
  assert.equal(mesh.material, original)
  enter()
  const other = new T.MeshBasicMaterial()
  mesh.material = other
  exit()
  assert.equal(mesh.material, other)
  enter()
  fx.dispose()
  assert.equal(mesh.material, other)
  assert.equal(scene.onBeforeRender, before)
})
