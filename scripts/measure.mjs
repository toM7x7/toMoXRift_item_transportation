// Local CPU workload only. Same rigs, same scene and deterministic steps before/after.
import { readdirSync, readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createFlight } from '../src/flight.ts'
import assert from 'node:assert/strict'
const dir = '../../lab/xrift-avatar-pose-control/vrm/'
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera()
for (let i = 0; i < 2000; i++) scene.add(new T.Object3D())
const rigs = []
for (const name of readdirSync(dir).filter((n) => n.endsWith('.vrm'))) {
  const buf = readFileSync(dir + name),
    loader = new GLTFLoader()
  loader.register(() => ({
    name: 'untextured',
    loadMaterial: () => Promise.resolve(new T.MeshBasicMaterial()),
  }))
  const { scene: g } = await loader.parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    '',
  )
  g.updateMatrixWorld(true)
  const box = new T.Box3().setFromObject(g, true),
    scale = 1.85 / (box.max.y - box.min.y)
  g.scale.multiplyScalar(scale)
  g.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-scale)
  g.position.y = -box.min.y * scale
  const root = new T.Group()
  root.add(g)
  rigs.push(root)
}
const a = [0, 0, 0],
  b = [4, 0, 0]
const data = []
let reads = 0
for (const root of rigs)
  root.traverse((m) => {
    if (!m.isMesh) return
    const original = m.getVertexPosition.bind(m)
    m.getVertexPosition = (...args) => {
      reads++
      return original(...args)
    }
  })
for (let i = 0; i < 9; i++)
  for (const root of rigs) {
    scene.add(root)
    root.position.set(0, 0, 0)
    scene.updateMatrixWorld(true)
    const start = performance.now()
    reads = 0
    const flight = createFlight(
      scene,
      { id: 'viewer', feet: a, height: 1.86, first: false, local: true },
      a,
      b,
      { kind: 'begin', side: 'A', seed: 620 },
      0,
    )
    const setup = performance.now() - start,
      initialReads = reads
    let arrival = 0,
      peak = 0,
      jumped = false,
      arrivedReads = 0
    for (let tick = 1; tick <= 138; tick++) {
      const before = performance.now(),
        n = reads
      const action = flight.frame(start + (tick * 1000) / 60, jumped ? b : a, false, camera)
      Reflect.apply(scene.onBeforeRender, scene, [])
      Reflect.apply(scene.onAfterRender, scene, [])
      const cost = performance.now() - before
      if (jumped) {
        arrival = Math.max(cost, arrival)
        arrivedReads += reads - n
      }
      peak = Math.max(peak, reads - n)
      if (action === 'jump') {
        jumped = true
        root.position.x = 4
        root.updateMatrixWorld(true)
      }
    }
    assert(jumped)
    assert.equal(initialReads, 0)
    assert(peak <= 210 && reads <= 2520 && reads > 0)
    assert(scene.getObjectByName('petal-stream')?.userData.surface)
    flight.dispose()
    scene.remove(root)
    if (i > 0) data.push({ setup, arrival, initialReads, arrivedReads, peak, reads })
  }
const stats = {}
for (const key of Object.keys(data[0])) {
  const sorted = data.map((r) => r[key]).sort((a, b) => a - b)
  stats[key] = {
    median: +sorted[Math.floor(sorted.length / 2)].toFixed(3),
    p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(3),
  }
}
console.log({ rigs: rigs.length, runs: data.length, ...stats })
