import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = 'output/playwright'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1120, height: 820 } })
const errors = []
page.on('pageerror', (err) => {
  console.error(err.message)
  errors.push(err.message)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.error(m.text().slice(0, 1000))
    errors.push(m.text())
  }
})
const wait = (ms) => page.waitForTimeout(ms)
const status = () =>
  page.evaluate(() => {
    const { feet, actions, active, surface, calls, events } = window.lab
    return { feet, actions, active, surface, calls, events }
  })
const ready = async (q) => {
  await page.goto('http://127.0.0.1:5493/' + q, { timeout: 90000 })
  await page.waitForFunction(() => window.lab?.ready, null, { timeout: 35000 })
  await wait(550)
  console.log(q, await status())
}
const snap = (name) => page.screenshot({ path: dir + '/' + name + '.png' })
const press = async (id) => assert(await page.evaluate((id) => window.lab.press('test:' + id), id))
const move = (pos) => page.evaluate((pos) => window.lab.move(pos), pos)
const enter = async () => {
  await page.evaluate(() => window.lab.enter())
  await page.waitForFunction(() => window.lab.active, null, { timeout: 6500 })
}
const finished = async () => {
  await page.waitForFunction(() => !window.lab.active, null, { timeout: 5500 })
  await wait(460)
}
try {
  if (!process.argv.includes('--play')) {
    await ready('')
    await snap('studio')
    await enter()
    await wait(550)
    console.log('moving', await status())
    await snap('depart')
    assert((await status()).surface)
    await wait(360)
    await snap('flight')
    await wait(420)
    await snap('return')
    await finished()
    assert.equal((await status()).calls, 1)
    await enter()
    await finished()
    assert.equal((await status()).calls, 2)
    console.log('round trip OK')
    await page.setViewportSize({ width: 512, height: 512 })
    await ready('?card')
    await enter()
    await wait(585)
    await snap('card')
    if (process.argv.includes('--quick')) process.exitCode = errors.length ? 1 : 0
    else {
      await ready('?setup&two')
      await move([-1.77, 0, 0])
      assert.equal(new Set((await status()).actions).size, (await status()).actions.length)
      await press('A:setup')
      await wait(150)
      await press('carry')
      await wait(140)
      await press('carry')
      await wait(140)
      assert(!(await status()).actions.includes('petal-transit:test:mark'))
      await press('carry')
      await move([2, 0, 0])
      await wait(260)
      await press('carry')
      await wait(170)
      assert(!(await status()).actions.includes('petal-transit:test:B:shadow'))
      await press('mark')
      await wait(200)
      assert((await status()).actions.includes('petal-transit:test:B:shadow'))
      await move([2, 0, -1.15])
      await wait(140)
      await press('B:night')
      await wait(170)
      await page.waitForFunction(() => window.lab.active, null, { timeout: 6000 })
      await wait(350)
      assert.equal((await status()).events[0].data.style, 'night')
      await move([4, 0, 0])
      await wait(400)
      assert.equal((await status()).calls, 0)
      assert(!(await status()).active)
      assert.equal((await status()).events.at(-1).data.kind, 'stop')
      await move([2, 0, -1.15])
      await page.waitForFunction(() => window.lab.actions.includes('petal-transit:test:A:setup'))
      await press('A:setup')
      await wait(190)
      await press('back')
      await wait(190)
      assert((await status()).actions.includes('petal-transit:test:B:shadow'))
      await press('B:off')
      await wait(190)
      await page.waitForFunction(() => window.lab.calls === 1, null, { timeout: 6000 })
      await wait(350)
      const plain = await status()
      assert(!plain.active && plain.calls === 1 && plain.events.length === 2)
      assert(Math.abs(plain.feet[0] + 1.77) < 0.02)
      await ready('?preview')
      assert.equal((await status()).actions.length, 0)
      await ready('?blocked')
      await page.evaluate(() => window.lab.enter())
      await wait(3550)
      assert(!(await status()).active)
      await ready('?empty')
      await enter()
      await wait(380)
      assert((await status()).active && !(await status()).surface)
      await finished()
      assert.equal((await status()).calls, 1)
      await ready('?fail')
      await enter()
      await wait(2300)
      assert.equal((await status()).calls, 1)
      assert(!(await status()).active)
      assert.equal((await status()).events.at(-1).data.kind, 'stop')
      await ready('?remote')
      await page.evaluate(() => {
        window.lab.send(1, 0, 'begin', 'other')
        window.lab.send(2, 5000)
      })
      await wait(150)
      assert(!(await status()).active)
      await page.evaluate(() => window.lab.send(3, 250))
      await wait(460)
      assert((await status()).surface)
      await wait(450)
      await move([1.77, 0, 0])
      await finished()
      await page.evaluate(() => window.lab.send(3, 0))
      await wait(300)
      assert.equal((await status()).calls, 0)
      assert(!(await status()).active)
      console.log(
        'registration, isolation, cancellation, preview, obstacle, fallback, missing arrival and observer OK',
      )
    }
  }
  if (!process.argv.includes('--quick')) {
    await page.setViewportSize({ width: 1120, height: 820 })
    await ready('?play')
    await snap('play')
    const walk = async (key, until) => {
      await page.keyboard.down(key)
      try {
        await page.waitForFunction(until, null, { timeout: 3500 })
      } finally {
        await page.keyboard.up(key)
      }
    }
    await walk('w', () => window.lab.feet[2] < 0.35)
    await page.waitForFunction(() => window.lab.feet[2] < -3.9 && !window.lab.active, null, { timeout: 9500 })
    await walk('s', () => window.lab.feet[2] > -3.1)
    await walk('w', () => window.lab.feet[2] < -3.68)
    await page.waitForFunction(() => Math.abs(window.lab.feet[2]) < 0.15 && !window.lab.active, null, {
      timeout: 9500,
    })
    console.log('DevEnvironment teleport round trip OK')
  }
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}
