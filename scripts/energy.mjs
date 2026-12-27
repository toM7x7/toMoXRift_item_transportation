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
    console.error(m.text().slice(0, 1550))
  }
})
const wait = (ms) => page.waitForTimeout(ms)
const press = async (id) =>
  assert(await page.evaluate((id) => window.lab.press('test:' + id), id), 'failed action ' + id)
const ready = async (q) => {
  await page.goto('http://127.0.0.1:5493/?' + q, { timeout: 90000 })
  await page.waitForFunction(() => window.lab?.ready)
  await wait(650)
}
const enter = async (mode) => {
  await press('A:' + mode)
  await wait(265)
  await page.evaluate(() => window.lab.enter())
}
const status = () =>
  page.evaluate(() => {
    const { calls, feet, fx, surface, beam, pass } = window.lab
    return { calls, feet, fx, surface, beam, pass }
  })
const output = 'output/playwright/'
mkdirSync(output, { recursive: true })
const snap = async (n) =>
  page
    .locator('canvas')
    .first()
    .screenshot({ path: output + n + '.png', timeout: 12000 })
const idle = () => page.waitForFunction(() => !window.lab.active)
try {
  await ready('film&frames')
  await press('A:hologram')
  await snap('pad')
  await page.evaluate(() => window.lab.enter())
  await page.waitForFunction(() => window.lab.pass === 'out' && window.lab.beam > 0.47, null, {
    timeout: 5000,
  })
  const a = await status()
  console.log('out', a)
  await snap('depart-scan')
  await page.waitForFunction(() => window.lab.pass === 'in' && window.lab.beam > 0.52, null, {
    timeout: 4200,
  })
  const b = await status()
  console.log('in', b)
  await snap('arrive-scan')
  await idle('B')
  assert(a.surface && b.surface && a.calls === 0 && b.calls === 1)
  await enter('lightning')
  await page.waitForFunction(() => window.lab.fx === 'lightning-stream', null, { timeout: 6000 })
  await wait(235)
  await snap('spark')
  await idle('A')
  assert.equal((await status()).calls, 2)
  const shots = await page.evaluate(() => window.lab.snapshots)
  for (const [name, data] of Object.entries(shots))
    writeFileSync(output + 'energy-' + name + '.png', Buffer.from(data.split(',')[1], 'base64'))
  console.log('snapshots', Object.keys(shots))
  assert.deepEqual(await page.evaluate(() => window.lab.events.map((e) => e.data.style)), [
    'hologram',
    'lightning',
  ])
  if (!process.argv.includes('--quick')) {
    await ready('remote')
    await page.evaluate(() => window.lab.send(42, 410, 'begin', undefined, 'hologram'))
    await wait(240)
    assert((await status()).surface)
    await wait(900)
    assert.equal((await status()).pass, 'out')
    await page.evaluate(() => window.lab.move([1.77, 0, 0]))
    await wait(280)
    assert.equal((await status()).pass, 'in')
    await wait(1400)
    assert.equal((await status()).fx, '')
    await page.evaluate(() => window.lab.send(43, 450, 'begin', undefined, 'lightning'))
    await wait(130)
    assert.equal((await status()).fx, 'lightning-stream')
    await wait(650)
    assert.equal((await status()).calls, 0)
    console.log('observer, delayed reveal and late lightning OK')
  }
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}
