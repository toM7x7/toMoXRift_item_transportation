import { chromium } from 'playwright'
import { readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 960, height: 700 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 250))
})
try {
  await page.goto('http://127.0.0.1:5493/', { timeout: 90000 })
  await page.waitForFunction(() => window.lab?.ready)
  const dir = '../../lab/xrift-avatar-pose-control/vrm/'
  const files = readdirSync(dir).filter((f) => f.endsWith('.vrm'))
  for (const [i, file] of files.entries()) {
    const calls = await page.evaluate(() => window.lab.calls)
    await page.locator('input[type=file]').setInputFiles(dir + file)
    await page.waitForFunction((count) => window.lab.loads > count, i)
    await page.waitForTimeout(550)
    const energy = process.argv.includes('--energy')
    const mode = energy
      ? i % 2
        ? 'lightning'
        : 'hologram'
      : process.argv.includes('--shadow')
        ? 'shadow'
        : 'sakura'
    assert(await page.evaluate((mode) => window.lab.press('test:A:' + mode), mode))
    await page.waitForTimeout(260)
    await page.evaluate(() => window.lab.enter())
    await page.waitForFunction(() => window.lab.active, null, { timeout: 6500 })
    if (mode === 'shadow') assert.equal(await page.evaluate(() => window.lab.fx), 'shadow-stream')
    await page.waitForFunction(() => window.lab.surface, null, { timeout: 1800 })
    const surface = await page.evaluate(() => window.lab.surface)
    if (energy)
      assert.equal(await page.evaluate(() => window.lab.fx), i % 2 ? 'lightning-stream' : 'hologram-stream')
    await page.waitForFunction(() => !window.lab.active)
    await page.waitForTimeout(450)
    assert.equal(await page.evaluate(() => window.lab.calls), calls + 1)
    console.log('VRM ' + (i + 1), surface ? 'surface' : 'fallback', 'arrived')
    assert(surface)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
