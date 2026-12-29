// Local-only, frame-stepped capture of the real item with the original lab actor.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { timing } from '../src/transit.ts'
import assert from 'node:assert/strict'

const [tag = 'draft', selection = 'all', size = '672', view = 'stage', rate = '0'] = process.argv.slice(2)
const width = Number(size),
  height = Math.round((width * 9) / 16),
  fps = Number(rate)
const dest = 'output/studio/' + tag
mkdirSync(dest, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
  ],
})
const page = await browser.newPage({ viewport: { width: 1120, height: 820 } })
const errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e.message)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text())
    console.error(m.text().slice(-2400))
  }
})
const moments = {
  shadow: [0.12, 0.36, 0.67, 0.88, 1.12, 1.44, 2, 2.2, 2.58, 2.88],
  hologram: [0.08, 0.31, 0.52, 0.72, 0.95, 1.2, 1.53, 1.79, 2.02, 2.39],
  lightning: [0.08, 0.13, 0.23, 0.27, 0.35, 0.42, 0.49, 0.58, 0.65, 0.8],
  sakura: [0.1, 0.32, 0.54, 0.7, 0.86, 1.1, 1.35, 1.54, 1.72, 1.96],
  night: [0.1, 0.32, 0.54, 0.7, 0.86, 1.1, 1.35, 1.54, 1.72, 1.96],
}
const shots = selection === 'all' ? Object.keys(moments) : selection.split(',')
try {
  await server.listen()
  await page.goto(server.resolvedUrls.local[0] + '?film&review' + (view === 'day' ? '&day' : ''), {
    timeout: 100000,
  })
  await page.waitForFunction(
    () => window.lab?.gl && window.lab.actions.includes('petal-transit:test:A:shadow'),
    null,
    { timeout: 60000 },
  )
  await page.evaluate(
    ({ width, height, view }) => {
      const l = window.lab,
        { gl, scene, camera } = l
      l.setFrameloop('never')
      gl.setPixelRatio(1)
      gl.setSize(width, height, false)
      camera.aspect = width / height
      camera.position.set(0, 2.68, 5.55)
      camera.fov = 31.5
      camera.lookAt(0, 1.19, 0)
      camera.updateProjectionMatrix()
      for (const side of ['A', 'B']) scene.getObjectByName('portal-menu-' + side).visible = view === 'menu'
      if (view === 'day') {
        scene.background.set('#88bdd2')
        scene.fog.color.set('#d1e6ef')
        scene.traverse((o) => {
          if (o.geometry?.type === 'BoxGeometry' && o.geometry.parameters.width === 30)
            o.material.color.set('#64854a')
        })
      }
      let t = 5000
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const g = canvas.getContext('2d', { alpha: false })
      l.frame = (style, idx, u, end) => {
        g.drawImage(gl.domElement, 0, 0)
        const [name, color] = {
          sakura: ['桜', '#ffb7c0'],
          night: ['夜桜', '#bfb8ff'],
          hologram: ['ホログラム', '#57eaff'],
          lightning: ['雷', '#ffd484'],
          shadow: ['影渡り', '#cba0f7'],
        }[style]
        g.save()
        g.scale(width / 1920, height / 1080)
        g.fillStyle = color
        g.fillRect(80, 52, 4, 78)
        g.font = '600 24px "Yu Gothic",sans-serif'
        g.fillText('花 移 り     /     0' + (idx + 1), 108, 73)
        g.font = '600 42px "Yu Mincho",serif'
        g.fillStyle = '#fff7f1'
        g.fillText(name, 106, 128)
        g.globalAlpha = Math.max(0, 1 - Math.min((u + 0.4) / 0.28, (end + 0.65 - u) / 0.38, 1))
        g.fillStyle = '#030518'
        g.fillRect(0, 0, 1920, 1080)
        g.restore()
        return canvas.toDataURL('image/jpeg', 0.989)
      }
      performance.now = () => t
      l.tick = (dt) => {
        t += dt * 1000
        l.advance(t / 1000, false)
      }
      l.tick(0.01)
      l.pose = (s, sign) => {
        const actor = l.subject
        if (actor?.skeleton) {
          const [, head, right, left] = actor.skeleton.bones
          const breath = Math.sin(t * 0.0029)
          actor.rotation.y = -sign * 0.13
          head.rotation.y = sign * (0.095 + 0.105 * Math.cos(t * 0.0021))
          head.rotation.z = -sign * 0.04 * breath
          head.rotation.x = 0.028 * breath
          right.rotation.z = 0.048 * breath + 0.042
          left.rotation.z = -right.rotation.z
        }
        if (view === 'close') {
          const side = s < 0.5 ? sign : -sign
          camera.position.set(1.38 * side, 1.65, 3.22)
          camera.fov = 41
          camera.lookAt(1.77 * side, 0.9, 0)
        }
        if (view === 'top') {
          camera.position.set(1.77 * sign, 2.24, 0.42)
          camera.fov = 49
          camera.lookAt(1.77 * sign, 0, 0)
        }
        camera.updateProjectionMatrix()
      }
    },
    { width, height, view },
  )
  // A low-poly scan plane has no central vertex. Measure the actual pixel
  // brightness, since corner-only distance checks cannot protect the eyes.
  const probes = await page.evaluate(async () => {
    const { panel } = await import('/src/effects/circuit.ts')
    const { gl, scene, camera } = window.lab
    const test = new scene.constructor()
    const eye = camera.clone()
    eye.up.set(0, 0, -1)
    const context = gl.getContext()
    const bytes = new Uint8Array(16 * 16 * 4)
    function sample(disk, height, first) {
      eye.position.set(0, height, 0)
      eye.lookAt(0, 0, 0)
      disk.light(0.62, 1, 1, first)
      gl.render(test, eye)
      context.readPixels(
        Math.floor(context.drawingBufferWidth / 2) - 8,
        Math.floor(context.drawingBufferHeight / 2) - 8,
        16,
        16,
        context.RGBA,
        context.UNSIGNED_BYTE,
        bytes,
      )
      return bytes.reduce((sum, channel, i) => sum + (i % 4 === 3 ? 0 : channel), 0)
    }
    return [false, true].map((bolt) => {
      const disk = panel('scan', bolt)
      disk.mesh.scale.setScalar(0.7)
      test.add(disk.mesh)
      const checks = [sample(disk, 0.1, true), sample(disk, 0.1, false), sample(disk, 0.95, true)]
      disk.dispose()
      return checks
    })
  })
  console.log('Near-eye, observer and distant light', probes)
  for (const [near, observer, distant] of probes) assert(near === 0 && observer > 0 && distant > 0)
  let number = 0
  for (const [idx, style] of shots.entries()) {
    const sign = idx % 2 === 0 ? -1 : 1
    const plan = timing(3.54, style)
    await page.evaluate(
      ({ sign, style }) => {
        const l = window.lab
        l.move([sign * 1.77, 0, -0.95])
        l.tick(0.04)
        l.tick(0.04)
        if (!l.press('test:A:' + style)) throw Error('menu not found')
      },
      { style, sign },
    )
    await page.waitForTimeout(100)
    const lead = fps ? 0.4 : 0
    await page.evaluate(
      ({ sign, lead, style }) => {
        const l = window.lab
        l.pose(0, sign)
        l.tick(0.032)
        l.tick(0.032)
        l.move([sign * 1.77, 0, 0])
        l.tick(0.02)
        // Repeatable ticket seed in the isolated review page only.
        let seed = 0x29bd32a1 + style.charCodeAt(0)
        Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
        for (let k = 0; k < Math.round((3 - lead) * 10); k++) l.tick(0.1)
        l.tick(0.001)
      },
      { sign, lead, style },
    )
    const list = fps
      ? Array.from({ length: Math.ceil((plan.end + 0.65 + lead) * fps) }, (_, i) => i / fps - lead)
      : moments[style]
    let prev = -lead
    for (const [i, t] of list.entries()) {
      const result = await page.evaluate(
        ({ t, prev, sign, plan, fps, style, idx }) => {
          const l = window.lab
          const n = Math.max(1, Math.ceil((t - prev) * 30))
          l.pose(t / plan.end, sign)
          for (let j = 0; j < n; j++) l.tick((t - prev) / n)
          return {
            url: fps ? l.frame(style, idx, t, plan.end) : l.gl.domElement.toDataURL('image/png'),
            calls: l.calls,
            fx: l.fx,
            draws: l.gl.info.render.calls,
          }
        },
        { t, prev, sign, plan, fps, style, idx },
      )
      prev = t
      const file = fps
        ? String(number).padStart(5, '0') + '.jpg'
        : style + '-' + String(i).padStart(2, '0') + '.png'
      writeFileSync(dest + '/' + file, Buffer.from(result.url.split(',')[1], 'base64'))
      if (!i || i === Math.floor(list.length / 2)) console.log(style, t, result.fx, result.draws)
      number++
    }
    const calls = await page.evaluate(() => {
      const l = window.lab
      for (let n = 0; n < 14; n++) l.tick(0.08)
      return l.calls
    })
    assert.equal(calls, idx + 1)
  }
  console.log(number, 'frames', width, height)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
