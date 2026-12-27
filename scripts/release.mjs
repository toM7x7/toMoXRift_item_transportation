import { chromium } from 'playwright'
import { createServer } from 'vite'
import { checkHandoff } from './handoff.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1120, height: 820 } })
const errors = []
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 240))
})
try {
  await server.listen()
  const base = server.resolvedUrls.local[0]
  let build = 'dist'
  // Replace only the local development harness import. Load the built entry
  // and inject the same shared modules the harness itself already imported.
  // Vite excludes dist from watching. Serve the exact on-disk build for
  // every entry/chunk request so a previous build cannot be tested instead.
  const loaded=new Set()
  await page.route(base+'dist/**',async route=>{
    const file=new URL(route.request().url()).pathname.split('/').pop()
    if(!/^[a-zA-Z0-9_-]+\.js$/.test(file))return route.abort()
    loaded.add(file)
    await route.fulfill({contentType:'application/javascript',body:readFileSync(build+'/'+file)})
  })
  await page.route('**/src/dev.tsx*', async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    const imports = {}
    for (const m of body.matchAll(/["'](\/node_modules\/\.vite\/deps\/([^"'?]+)\.js\?v=[^"']+)["']/g))
      imports[m[2]] = m[1]
    const keys = {
      react: 'react',
      three: 'three',
      'react/jsx-runtime': 'react_jsx-runtime',
      '@react-three/fiber': '@react-three_fiber',
      '@react-three/rapier': '@react-three_rapier',
      '@xrift/world-components': '@xrift_world-components',
    }
    const urls = Object.fromEntries(
      Object.entries(keys).map(([name, k]) => [
        name,
        imports[k] ?? (k === 'react_jsx-runtime' ? imports['react_jsx-dev-runtime'] : null),
      ]),
    )
    const replacement = `const petalRemote=await import('/dist/remoteEntry.js')
  const sharedUrls=${JSON.stringify(urls)}
  const shared={}
  for(const [name,url] of Object.entries(sharedUrls)){
   if(!url)throw new Error('Missing test provider '+name)
   const provider=await import(url)
   const actual=name==='react/jsx-runtime'&&!provider.jsx?await import('/node_modules/.vite/deps/react_jsx-runtime.js'):provider
   shared[name]={'1.0.0':{get:async()=>()=>actual}}
  }
  petalRemote.init(shared)
  const {Item,config}=(await petalRemote.get('./Item'))()
  window.releaseOK=config?.singlePlace===true&&typeof Item==='function'`
    const replaced = body.replace(
      /import\s*\{\s*Item\s*\}\s*from\s*["']\/src\/Item\.tsx[^"']*["'];?/,
      replacement,
    )
    if (replaced === body) console.error('Dev import not located')
    console.log('Shared modules', urls)
    await route.fulfill({ response, body: replaced })
  })
  if (process.argv.includes('--compare-v5')) {
    build = 'output/v5'
    await checkHandoff(page, base, true)
    loaded.clear()
    build = 'dist'
  }
  await checkHandoff(page, base, false)
  await page.goto(base, { timeout: 60000 })
  await page.waitForFunction(() => window.releaseOK && window.lab?.ready, null, { timeout: 22000 })
  console.log('files',Array.from(loaded),'first frame',await page.evaluate(()=>window.lab.actions))
  assert.equal(loaded.size,3)
  await page.waitForFunction(()=>window.lab.actions.includes('petal-transit:test:A:shadow'),null,{timeout:12000})
  console.log('registered after mount',await page.evaluate(()=>window.lab.actions.length))
  const modes = ['shadow', 'hologram', 'lightning', 'sakura', 'night']
  for (const [i, mode] of modes.entries()) {
    await page.waitForFunction(s=>window.lab.actions.includes('petal-transit:test:A:'+s),mode,{timeout:5000})
    assert(await page.evaluate((s) => window.lab.press('test:A:' + s), mode))
    await page.waitForTimeout(220)
    await page.evaluate(() => window.lab.enter())
    await page.waitForFunction(() => window.lab.active && window.lab.surface, null, { timeout: 7000 })
    if (mode === 'shadow') {
      await page.waitForFunction(() => window.lab.pass === 'sink' && window.lab.depth > 0.35)
      await page.waitForFunction(() => window.lab.pass === 'rise' && window.lab.depth > 0.35)
    }
    await page.waitForFunction((n) => window.lab.calls === n && !window.lab.active, i + 1, { timeout: 5500 })
    console.log('built module', mode, 'OK')
  }
  assert.deepEqual(await page.evaluate(() => window.lab.events.map((e) => e.data.style)), modes)
  const movie = await page.evaluate(async () => {
    const video = document.createElement('video')
    video.src = '/docs/shadow.webm'
    video.muted = true
    await video.play()
    await new Promise((resolve) => video.addEventListener('ended', resolve, { once: true }))
    return [
      video.videoWidth,
      video.videoHeight,
      video.currentTime,
      video.getVideoPlaybackQuality().totalVideoFrames,
    ]
  })
  console.log('Decoded recording', movie)
  assert(movie[2] > 5 && movie[3] > 30)
  assert(readFileSync('dist/thumbnail.png').equals(readFileSync('public/thumbnail.png')))
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
  await server.close()
}
