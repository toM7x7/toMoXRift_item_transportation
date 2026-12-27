import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { timing } from '../src/transit.ts'

// Run the built Item as a spectator. Advance its clock explicitly so even a
// slow GPU draws the same two 30 Hz samples rather than skipping the jump.
export async function checkHandoff(page, base, baseline) {
  await page.goto(base + '?remote&film', { timeout: 60000 })
  await page.waitForFunction(() => window.releaseOK && window.lab?.ready && window.lab.subject)
  const folder = 'output/playwright/handoff/' + (baseline ? 'v5' : 'current')
  mkdirSync(folder, { recursive: true })
  const modes = ['hologram', 'shadow', 'sakura', 'night', 'lightning']
  for (const [i, mode] of modes.entries()) {
    const result = await page.evaluate(async ({ mode, seed, plan }) => {
      const lab = window.lab, mesh = lab.subject, original = mesh.material
      let scene = mesh
      while (!scene.isScene) scene = scene.parent
      const draw = mesh.onBeforeRender, finish = scene.onAfterRender
      const now = performance.now, date = Date.now
      let ms = now.call(performance), raw = false, drawn = false, frames = 0
      const epoch = date()
      performance.now = () => ms
      Date.now = () => epoch
      mesh.onBeforeRender = function (...args) {
        drawn = true
        raw ||= this.material === original
        draw.apply(this, args)
      }
      scene.onAfterRender = function (...args) {
        frames++
        finish.apply(this, args)
      }
      const start = ms
      async function sample(t, reported, rendered) {
        ms = start + t * 1000
        lab.move([reported, 0, 0])
        lab.renderedFeet = [rendered, 0, 0]
        raw = drawn = false
        const until = frames + 2
        while (frames < until) await new Promise(requestAnimationFrame)
        return { raw, drawn, restored: mesh.material === original }
      }
      try {
        await sample(0, -1.77, -1.77)
        lab.send(seed, 0, 'begin', undefined, mode)
        await sample(0.01, -1.77, -1.77)
        await sample(0.04, -1.77, -1.77)
        const before = await sample(plan.jump - 0.1, -1.77, -1.77)
        const first = await sample(plan.jump + 1 / 30, 1.77, -0.59)
        const shot = await new Promise(resolve => requestAnimationFrame(() => {
          // Capture immediately after a render, before the drawing buffer clears.
          const old = scene.onAfterRender
          scene.onAfterRender = function (...args) {
            scene.onAfterRender = old
            old.apply(this, args)
            resolve(args[0].domElement.toDataURL('image/png'))
          }
        }))
        const second = await sample(plan.jump + 2 / 30, 1.77, 0.59)
        const reveal = await sample(plan.rebuild + 0.11, 1.77, 1.77)
        const after = await sample(plan.end + 0.05, 1.77, 1.77)
        return { before, first, second, reveal, after, shot, calls: lab.calls }
      } finally {
        performance.now = now
        Date.now = date
        lab.renderedFeet = null
        mesh.onBeforeRender = draw
        scene.onAfterRender = finish
      }
    }, { mode, seed: 400 + i, plan: timing(3.54, mode) })
    const { shot, first, second, before, reveal, after, calls } = result
    writeFileSync(folder + '/' + mode + '.png', Buffer.from(shot.split(',')[1], 'base64'))
    console.log(folder, mode, 'raw frames', Number(first.raw) + Number(second.raw))
    assert.equal(calls, 0)
    for (const sample of [before, first, second, reveal, after]) assert(sample.restored)
    for (const sample of [before, reveal]) assert(sample.drawn && !sample.raw)
    for (const sample of [first, second]) {
      assert.equal(sample.raw, baseline)
      assert.equal(sample.drawn, baseline)
    }
    assert(after.raw)
  }
}
