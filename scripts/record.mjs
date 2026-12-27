import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const shadow = process.argv.includes('--shadow')
const energy = process.argv.includes('--energy')
const page = await browser.newPage({
  viewport: { width: 1400, height: 1150 },
  deviceScaleFactor: shadow || energy ? 1.5 : 1,
})
try {
  await page.goto('http://127.0.0.1:5493/' + (energy || shadow ? '?film' : ''), { timeout: 90000 })
  await page.waitForFunction(() => window.lab?.ready)
  await page.waitForTimeout(800)
  const modes = shadow ? ['shadow'] : energy ? ['hologram', 'lightning'] : ['sakura', 'night']
  const movie = await page.evaluate(async (modes) => {
    const canvas = document.querySelector('canvas')
    const stream = canvas.captureStream(30)
    const parts = []
    const recorder = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp9',
      videoBitsPerSecond: 5500000,
    })
    const result = new Promise((resolve) => {
      recorder.ondataavailable = (e) => parts.push(e.data)
      recorder.onstop = () => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.readAsDataURL(new Blob(parts))
      }
    })
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    for (const [i, mode] of modes.entries()) {
      if (!window.lab.press('test:A:' + mode)) throw Error('missing menu action')
      await wait(350)
      if (i === 0) recorder.start()
      await wait(440)
      await window.lab.enter()
      const end = performance.now() + 9500
      while (window.lab.calls <= i || window.lab.active) {
        if (performance.now() > end) throw Error('trip not completed')
        await wait(50)
      }
      await wait(720)
    }
    recorder.stop()
    return result
  }, modes)
  assert.equal(await page.evaluate(() => window.lab.calls), modes.length)
  assert.deepEqual(await page.evaluate(() => window.lab.events.map((e) => e.data.style)), modes)
  const bytes = Buffer.from(movie.split(',')[1], 'base64')
  assert(bytes.length > 60000)
  mkdirSync('docs', { recursive: true })
  writeFileSync(
    shadow ? 'docs/shadow.webm' : energy ? 'docs/hologram-lightning.webm' : 'docs/petal-transit.webm',
    bytes,
  )
  console.log(bytes.length, 'bytes', modes)
} finally {
  await browser.close()
}
