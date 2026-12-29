import { createServer } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('output/playwright', { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const touch = !process.argv.includes('--mouse')
const page = await browser.newPage({
  hasTouch: touch,
  isMobile: touch,
  viewport: { width: 1100, height: 800 },
})
page.on('pageerror', (e) => console.error(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') console.log('error', m.text().slice(0, 160))
})
const wait = (n) => page.waitForTimeout(n)
const info = () =>
  page.evaluate(() => [window.lab.actions, window.lab.feet, !!document.pointerLockElement, window.lab.pitch])
const snap = (n) =>
  page.screenshot({ path: 'output/playwright/' + (touch ? 'touch-' : 'field-') + n + '.png' })
const has = async (name) => (await info())[0].includes('petal-transit:test:' + name)
const tap = async () => {
  if (touch) await page.getByText('インタラクト', { exact: true }).tap({ timeout: 3500 })
  else await page.mouse.click(550, 400)
  await wait(440)
}
const grab = async () => {
  if (touch) await page.getByText(/^(掴む|離す)$/).tap({ timeout: 3500 })
  else await tap()
  await wait(480)
}
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
try {
  await server.listen()
  await page.goto(server.resolvedUrls.local[0] + '?play&setup', { timeout: 90000 })
  await page.waitForFunction(
    () => window.lab?.ready && window.lab.grounded && Math.abs(window.lab.feet[1]) < 0.08,
  )
  await wait(750)
  console.log('before', await info())
  await snap('start')
  if (!touch) await tap()
  if (!(await has('carry'))) await tap()
  await wait(450)
  console.log('edit', await info())
  await snap('edit')
  assert(await has('carry'))
  await grab()
  console.log('gripped', await info())
  await snap('grip')
  assert(!(await has('pick')))
  if (touch) assert(!(await has('carry')))
  await page.keyboard.down('w')
  await wait(1200)
  await page.keyboard.up('w')
  await wait(350)
  console.log('moved', await info())
  await snap('walk')
  const coords = (await info())[1]
  assert(coords[2] < -2)
  await grab()
  console.log('placed', await info())
  await snap('target')
  assert(await has('mark'))
  assert(!(await has('B:shadow')))
  await tap()
  await snap('saved')
  console.log('confirmed', await info())
  assert(await has('B:shadow'))
  assert(Math.abs((await info())[3]) < 0.015)
  // Aim for the actual ring. Pointer carry and touch grip use different
  // offsets. Correct any overshoot with short steps, as in manual testing.
  const goal = await page.evaluate(() => window.lab.destination)
  assert.equal(goal.length, 3)
  for (let i = 0; i < 5; i++) {
    const feet = (await info())[1]
    if (await page.evaluate(() => window.lab.departures.length)) break
    const dz = feet[2] - goal[2],
      dx = feet[0] - goal[0]
    console.log('distance from B', dx, dz)
    if (Math.hypot(dx, dz) < 0.45) break
    const axis = Math.abs(dx) > Math.abs(dz) ? 0 : 2
    const diff = axis === 0 ? dx : dz
    const key = axis === 0 ? (diff > 0 ? 'a' : 'd') : diff > 0 ? 'w' : 's'
    await page.keyboard.down(key)
    await page.waitForFunction(
      ({ goal, axis, diff }) => (window.lab.feet[axis] - goal[axis]) * Math.sign(diff) < 0.31,
      { goal, axis, diff },
      { timeout: 4500 },
    )
    await page.keyboard.up(key)
    await wait(390)
  }
  // A busy GPU can finish a flight between two screenshots. Check the
  // recorded rising edge and launch point rather than sampling a transient.
  await page.waitForFunction(() => window.lab.departures.length > 0, null, { timeout: 12000 })
  const [onPad] = await page.evaluate(() => window.lab.departures)
  console.log('departed', onPad, 'from pad', goal)
  assert(Math.hypot(onPad[0] - goal[0], onPad[2] - goal[2]) < 0.58)
  await page.waitForFunction(() => Math.abs(window.lab.feet[2]) < 0.15 && !window.lab.active, null, {
    timeout: 6500,
  })
  await snap('home')
  await wait(3780)
  assert(Math.abs((await info())[1][2]) < 0.15)
  assert.equal(await page.evaluate(() => window.lab.departures.length), 1)
  console.log('marker and automatic return OK')
} finally {
  await browser.close()
  await server.close()
}
