import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } })
const errors = []
page.on('pageerror', (e) => {
  console.error(e.message)
  errors.push(e.message)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text())
    console.error(m.text().slice(0, 1700))
  }
})
const wait = (ms) => page.waitForTimeout(ms)
const ready = async (q) => {
  await page.goto('http://127.0.0.1:5493/?' + q, { timeout: 80000 })
  await page.waitForFunction(() => window.lab?.ready)
  await wait(440)
}
const move = (pos) => page.evaluate((p) => window.lab.move(p), pos)
const status = () =>
  page.evaluate(() => {
    const { calls, feet, fx, surface, depth, pass, menu, progress, pitch, grounded } = window.lab
    return { calls, feet, fx, surface, depth, pass, menu, progress, pitch, grounded }
  })
const press = async (action) => assert(await page.evaluate((id) => window.lab.press('test:' + id), action))
const waitFor = (fn) => page.waitForFunction(fn, null, { timeout: 9000 })
const output = 'output/playwright/'
mkdirSync(output, { recursive: true })
const snap = (n) =>
  page
    .locator('canvas')
    .first()
    .screenshot({ path: output + n + '.png', timeout: 12000 })
try {
  await ready('film&frames')
  const menu = (await status()).menu
  assert.equal(menu.length, 3)
  await press('A:shadow')
  await wait(220)
  await move([-1.77, 0, 0])
  await wait(1460)
  await snap('v4-wait')
  const halfway = await status()
  console.log('waiting', halfway)
  assert(halfway.progress > 0 && halfway.progress < 1)
  assert.deepEqual(halfway.menu, menu)
  await move([-1.77, 0, -0.96])
  await wait(1790)
  assert.equal((await status()).progress, 0)
  assert.equal((await status()).fx, '')
  assert.equal((await status()).calls, 0)
  await move([-1.77, 0, 0])
  const start = performance.now()
  await waitFor(() => window.lab.fx === 'shadow-stream')
  const duration = performance.now() - start
  console.log('activation after', duration, 'ms')
  assert(duration >= 2950)
  await waitFor(() => window.lab.pass === 'sink' && window.lab.depth > 0.4)
  const a = await status()
  console.log('sink', a)
  await waitFor(() => window.lab.pass === 'rise' && window.lab.depth < 1.75)
  const b = await status()
  console.log('rise', b)
  assert(a.surface && b.surface && a.calls === 0 && b.calls === 1)
  assert.deepEqual(b.menu, menu)
  await waitFor(() => !window.lab.active)
  const shots = await page.evaluate(() => window.lab.snapshots)
  for (const [name, data] of Object.entries(shots))
    writeFileSync(output + 'shadow-' + name + '.png', Buffer.from(data.split(',')[1], 'base64'))
  assert(shots.sink && shots.rise)
  await wait(4350)
  assert.equal((await status()).calls, 1)
  assert.equal((await status()).fx, '')
  await press('B:off')
  await page.evaluate(() => window.lab.enter())
  await waitFor(() => window.lab.calls === 2 && window.lab.feet[0] < 0)
  assert((await status()).feet[0] < 0)
  await ready('remote')
  assert.equal(await page.evaluate(() => window.lab.actions.length), 0)
  await page.evaluate(() => window.lab.send(44, 435, 'begin', undefined, 'shadow'))
  await wait(345)
  assert((await status()).surface)
  await wait(985)
  assert.equal((await status()).pass, 'sink')
  await move([1.77, 0, 0])
  await wait(205)
  assert.equal((await status()).pass, 'rise')
  await wait(1500)
  assert.equal((await status()).calls, 0)
  assert.equal((await status()).fx, '')
  console.log('no premature jump, no return loop, exit/re-entry, delayed observer OK')
  await ready('play')
  await press('A:shadow')
  await wait(185)
  await snap('v4-sdk')
  const before = await status()
  await page.keyboard.down('w')
  await waitFor(() => window.lab.feet[2] < 0.36)
  await page.keyboard.up('w')
  await wait(400)
  console.log('standing in SDK', await status())
  await waitFor(() => window.lab.fx === 'shadow-stream')
  await waitFor(() => window.lab.feet[2] < -3.95 && !window.lab.active)
  await wait(3550)
  const after = await status()
  console.log('SDK after waiting on B', after)
  assert(!after.fx && Math.abs(after.feet[2] + 4) < 0.1 && Math.abs(after.pitch - before.pitch) < 0.01)
  assert.deepEqual(before.menu, after.menu)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
