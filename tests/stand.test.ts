import test from 'node:test'
import assert from 'node:assert/strict'
import { makeDwell } from '../src/dwell.ts'
import { timing, type Point } from '../src/transit.ts'
import { shadowAt } from '../src/effects/shadow.ts'
const a: Point = [2, 0, 1],
  b: Point = [6, 1, 1],
  edge: Point = [2.72, 0, 1]
test('3s on the pad, one trip only, unlatched by a grounded exit', () => {
  const state = makeDwell()
  for (let t = 0; t < 3000; t += 100) assert.equal(state.tick(t, a, a, b, true, false), null)
  assert.equal(state.tick(2999, a, a, b, true, false), null)
  assert.equal(state.tick(3000, a, a, b, true, false), 'A')
  for (let t = 3100; t < 10500; t += 100) assert.equal(state.tick(t, b, a, b, true, t < 5800), null)
  state.tick(10500, edge, a, b, false, false)
  for (let t = 10600; t < 14600; t += 100) assert.equal(state.tick(t, b, a, b, true, false), null)
  state.tick(14600, edge, a, b, true, false, 2)
  for (let t = 14700; t < 17700; t += 100) assert.equal(state.tick(t, b, a, b, true, false), null)
  assert.equal(state.tick(17700, b, a, b, true, false), 'B')
})
test('walking, jumping, changing gates, editing, a moved destination or a suspended tab restart the count', () => {
  for (const reason of ['air', 'walk', 'other', 'edit', 'moved', 'paused', 'exit', 'floor', 'style']) {
    const state = makeDwell()
    for (let t = 0; t <= 2800; t += 100) state.tick(t, a, a, b, true, false)
    assert(state.meter.progress > 0.9)
    if (reason === 'style') state.reset()
    else if (reason !== 'paused')
      state.tick(
        2900,
        reason === 'exit' ? edge : reason === 'other' ? b : reason === 'floor' ? [2, 0.64, 1] : a,
        a,
        reason === 'edit' ? null : reason === 'moved' ? [5, 1, 1] : b,
        reason !== 'air',
        false,
        reason === 'walk' ? 1 : 0,
      )
    assert.equal(state.tick(3450 - (reason === 'paused' ? 0 : 450), a, a, b, true, false), null, reason)
    assert.equal(state.meter.progress, 0, reason)
  }
})
test('shadow covers the body between gates and rises monotonically after arrival', () => {
  const plan = timing(6, 'shadow')
  for (const height of [0.35, 1.8, 5]) {
    let prev = 0
    for (let i = 0; i < 135; i++) {
      const s = shadowAt(i / 100, false, plan, height)
      assert(s.depth >= prev)
      prev = s.depth
    }
    assert(prev > height)
    const waiting = shadowAt(plan.rebuild, false, plan, height)
    assert(waiting.ink && waiting.depth > height && waiting.emerge > 0.6)
    for (let i = 0; i < 145; i++) {
      const s = shadowAt(plan.rebuild + i / 100, true, plan, height)
      assert(s.depth <= prev)
      prev = s.depth
    }
    assert.equal(prev, 0)
    assert(!shadowAt(plan.end, true, plan, height).ink)
  }
})
