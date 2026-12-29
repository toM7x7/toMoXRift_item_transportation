import { createRoot } from 'react-dom/client'
import { Canvas, useFrame } from '@react-three/fiber'
import { Physics, RigidBody } from '@react-three/rapier'
import { Suspense, useMemo, useState } from 'react'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  XRiftProvider,
  ItemProvider,
  useXRift,
  useUsers,
  type PlayerMovement,
  type InstanceEventContextValue,
} from '@xrift/world-components'
import { Item } from './Item'
import type { Point } from './transit'
import { Gallery } from './Gallery'
import './studio.css'

const params = new URLSearchParams(location.search),
  review = params.has('review'),
  card = params.has('card'),
  play = params.has('play'),
  film = params.has('film'),
  remote = params.has('remote')
const start: Point = [-1.77, 0, 0],
  end: Point = [1.77, 0, 0]
const owner = { id: 'dev-local-user', displayName: 'Lab', avatarUrl: null, isLocalUser: true }
const user = { id: owner.id, displayName: 'Lab', avatarUrl: null, isGuest: true }
const observer = { ...user, id: 'observer' }
const p = new T.Vector3(...start)
if (!remote) p.z = -0.92
let walking = false
const movement = (position: T.Vector3): PlayerMovement => ({
  position,
  direction: { x: 0, z: 0 },
  horizontalSpeed: walking ? 2 : 0,
  verticalSpeed: 0,
  rotation: { yaw: 0, pitch: 0 },
  isGrounded: true,
  isJumping: false,
})
const users = {
  localUser: remote ? observer : user,
  remoteUsers: remote ? [user] : [],
  getLocalMovement: () => movement(remote ? new T.Vector3(0, 0, 4) : p),
  getMovement: (id: string) => (remote && id === user.id ? movement(p) : undefined),
  getLocalAvatarHeight: () => ({ height: 1.86, eyeHeight: 1.6 }),
  getAvatarHeight: () => ({ height: 1.86, eyeHeight: 1.6 }),
}
const handlers = new Map<string, (d: unknown) => void>()
const events: InstanceEventContextValue = {
  subscribe(k, cb) {
    handlers.set(k, cb)
    return () => {
      handlers.delete(k)
    }
  },
  emit(k, data) {
    lab.events.push({ k, data })
  },
}
const lab = {
  ready: false,
  destination: [] as number[],
  departures: [] as number[][],
  pitch: 0,
  calls: 0,
  events: [] as unknown[],
  actions: [] as string[],
  feet: [0, 0, 0],
  active: false,
  surface: false,
  loads: 0,
  fx: '',
  pass: '',
  beam: 0,
  depth: 0,
  menu: [] as number[],
  progress: 0,
  grounded: false,
  // Observer test: move the rendered rig independently from getMovement().
  renderedFeet: null as Point | null,
  subject: null as T.Object3D | null,
  async enter() {
    if (walking || lab.active) return
    walking = true
    const target = p.x < 0 ? start : end
    const z = p.z
    const walk = async (from: number, to: number) => {
      const t = performance.now()
      for (;;) {
        const f = Math.min(1, (performance.now() - t) / 420)
        p.set(target[0], 0, from + (to - from) * f)
        if (f >= 1) break
        await new Promise(requestAnimationFrame)
      }
    }
    if (Math.abs(z) < 0.69) await walk(z, -0.92)
    await walk(p.z, 0)
    walking = false
  },
  snapshots: {} as Record<string, string>,
  press(_id: string) {
    return false
  },
  move(pos: Point) {
    p.fromArray(pos)
  },
  send(seed = 5, age = 0, kind = 'begin', senderId = user.id, style?: string) {
    handlers.get('petal-transit:test:travel')?.({
      senderId,
      timestamp: Date.now() - age,
      payload: { kind, seed, side: 'A', style },
    })
  },
}
Object.assign(window, { lab })
const teleport = {
  teleport: ({ position }: { position: Point }) => {
    lab.calls++
    if (!params.has('fail')) p.fromArray(position)
  },
}

// Original four-bone studio actor. No avatar assets are bundled.
function doll() {
  const geometry: T.BufferGeometry[] = []
  const color = new T.Color()
  function part(g: T.BufferGeometry, x: number, y: number, z: number, c: string, bone = 0, roll = 0) {
    g.rotateZ(roll)
    g.translate(x, y, z)
    const n = g.attributes.position.count
    const indices = [],
      weights = [],
      colors = []
    color.set(c)
    for (let i = 0; i < n; i++) {
      indices.push(bone, 0, 0, 0)
      weights.push(1, 0, 0, 0)
      colors.push(color.r, color.g, color.b)
    }
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
    g.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.push(g)
  }
  function ball(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    bone = 0,
    r = 0,
  ) {
    part(new T.SphereGeometry(1, 24, 16).scale(w, h, d), x, y, z, c, bone, r)
  }
  const hair = '#261936',
    plum = '#46223f',
    cream = '#ffe2ce',
    gold = '#f8c468'
  const rose = '#b42454',
    petal = '#ff7395',
    midnight = '#232043'
  // A single weighted mesh. Hem, obi, boots, hands and the hair ornaments
  // all take part in the same material and surface sampling as a VRM.
  const band = (top: number, bottom: number, y: number, h: number, c: string) =>
    part(new T.CylinderGeometry(top, bottom, h, 48), 0, y, 0, c)
  ball(0, 1.432, -0.065, 0.317, 0.329, 0.27, hair, 1)
  ball(0, 1.405, 0.025, 0.256, 0.252, 0.235, cream, 1)
  ball(0, 1.18, 0, 0.089, 0.144, 0.084, cream)
  for (const k of [-1, 1]) {
    ball(0.25 * k, 1.37, 0.015, 0.048, 0.061, 0.045, cream, 1)
    ball(0.248 * k, 1.412, 0.068, 0.056, 0.204, 0.068, plum, 1, 0.095 * k)
    ball(0.26 * k, 1.3, 0.013, 0.055, 0.18, 0.05, hair, 1, -0.115 * k)
    ball(0.28 * k, 1.55, -0.066, 0.105, 0.116, 0.115, hair, 1)
    ball(0.272 * k, 1.51, -0.041, 0.116, 0.025, 0.111, rose, 1, 0.35 * k)
    ball(0.266 * k, 1.535, -0.036, 0.111, 0.009, 0.117, gold, 1, 0.35 * k)
    const xx = 0.099 * k
    ball(xx, 1.392, 0.24, 0.035, 0.055, 0.017, hair, 1)
    ball(xx, 1.382, 0.248, 0.024, 0.035, 0.011, '#783448', 1)
    ball(xx, 1.393, 0.252, 0.018, 0.028, 0.009, '#361b38', 1)
    ball(xx - 0.008, 1.413, 0.261, 0.011, 0.012, 0.005, '#fffff0', 1)
    ball(xx + 0.006, 1.365, 0.258, 0.012, 0.005, 0.003, '#ffb377', 1)
    ball(xx + 0.021 * k, 1.429, 0.243, 0.034, 0.009, 0.008, hair, 1, 0.33 * k)
    ball(xx, 1.477, 0.225, 0.04, 0.006, 0.007, plum, 1, -0.08 * k)
    ball(0.15 * k, 1.341, 0.208, 0.033, 0.01, 0.01, '#ff9997', 1, -0.08 * k)
    ball(0.25 * k, 1.244, 0.11, 0.019, 0.034, 0.019, gold, 1)
    ball(0.095 * k, 0.324, 0.005, 0.069, 0.257, 0.072, '#fff4ec')
    ball(0.1 * k, 0.079, 0.043, 0.085, 0.079, 0.134, midnight)
    ball(0.1 * k, 0.037, 0.045, 0.089, 0.035, 0.139, hair)
    part(new T.CylinderGeometry(0.083, 0.079, 0.154, 24), 0.1 * k, 0.161, 0.006, midnight)
    part(new T.CylinderGeometry(0.085, 0.085, 0.019, 24), 0.1 * k, 0.229, 0.005, gold)
    ball(0.1 * k, 0.157, 0.085, 0.027, 0.027, 0.013, rose)
    const bone = k === 1 ? 2 : 3
    ball(0.16 * k, 1.091, 0, 0.098, 0.092, 0.109, rose, bone)
    part(new T.CylinderGeometry(0.092, 0.145, 0.369, 28), 0.258 * k, 0.959, 0, rose, bone, 0.58 * k)
    part(new T.CylinderGeometry(0.142, 0.146, 0.023, 28), 0.35 * k, 0.823, 0, gold, bone, 0.58 * k)
    part(new T.CylinderGeometry(0.133, 0.138, 0.047, 28), 0.36 * k, 0.804, 0, midnight, bone, 0.58 * k)
    ball(0.399 * k, 0.744, 0.028, 0.054, 0.083, 0.048, cream, bone, 0.53 * k)
    ball(0.372 * k, 0.745, 0.07, 0.024, 0.043, 0.023, cream, bone, 0.3 * k)
    for (let j = 0; j < 3; j++)
      ball(k * (0.285 + j * 0.026), 0.93 - 0.027 * j, 0.122, 0.014, 0.014, 0.01, petal, bone)
  }
  ball(-0.132, 1.592, 0.157, 0.219, 0.093, 0.104, plum, 1, 0.67)
  ball(0.12, 1.588, 0.15, 0.175, 0.091, 0.118, hair, 1, -0.73)
  ball(-0.018, 1.591, 0.207, 0.113, 0.048, 0.076, hair, 1, 0.77)
  ball(-0.158, 1.637, 0.207, 0.086, 0.009, 0.015, '#88506a', 1, 0.51)
  ball(0.116, 1.655, 0.211, 0.066, 0.008, 0.017, '#74435e', 1, -0.49)
  part(new T.TorusGeometry(0.042, 0.005, 8, 18, 1.36), 0, 1.351, 0.247, '#a74351', 1, -2.25)
  band(0.169, 0.114, 1.045, 0.257, midnight)
  band(0.113, 0.309, 0.726, 0.406, rose)
  band(0.278, 0.313, 0.54, 0.067, midnight)
  band(0.301, 0.311, 0.561, 0.014, gold)
  band(0.312, 0.316, 0.509, 0.012, petal)
  band(0.141, 0.14, 0.906, 0.119, '#ecac4c')
  band(0.143, 0.144, 0.918, 0.03, rose)
  for (const k of [-1, 1]) {
    ball(0.043 * k, 1.083, 0.129, 0.026, 0.101, 0.025, '#fff0dc', 0, -k * 0.575)
    ball(0.095 * k, 0.889, -0.13, 0.138, 0.089, 0.074, rose, 0, 0.38 * k)
  }
  for (let j = 0; j < 18; j++) {
    const a = (j * Math.PI) / 9
    ball(0.284 * Math.sin(a), 0.592, 0.284 * Math.cos(a), 0.012, 0.02, 0.012, gold)
    ball(0.245 * Math.sin(a), 0.67, 0.245 * Math.cos(a), 0.021, 0.052, 0.021, petal, 0, 0.23 * Math.sin(a))
  }
  function blossom(x: number, y: number, z: number, r: number, bone: number) {
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5
      ball(
        x + r * 0.63 * Math.sin(a),
        y + r * 0.63 * Math.cos(a),
        z,
        r * 0.37,
        r * 0.56,
        r * 0.27,
        i % 2 ? petal : '#ffb6c4',
        bone,
        -a,
      )
    }
    ball(x, y, z + 0.022, r * 0.28, r * 0.28, r * 0.23, gold, bone)
  }
  blossom(0.255, 1.58, 0.173, 0.082, 1)
  blossom(0.2, 1.645, 0.183, 0.048, 1)
  blossom(0.012, 0.923, 0.153, 0.048, 0)
  const mesh = new T.SkinnedMesh(
    mergeGeometries(geometry)!,
    new T.MeshStandardMaterial({ vertexColors: true }),
  )
  const hips = new T.Bone(),
    head = new T.Bone(),
    arm = new T.Bone(),
    left = new T.Bone()
  hips.name = 'hips'
  head.name = 'head'
  arm.name = 'arm'
  hips.position.y = 0.86
  head.position.y = 0.57
  arm.position.set(0.15, 0.23, 0)
  left.position.set(-0.15, 0.23, 0)
  hips.add(head, arm, left)
  mesh.add(hips)
  mesh.bind(new T.Skeleton([hips, head, arm, left]))
  mesh.rotation.y = 0.22
  return mesh
}
function Actor({ model }: { model: T.Object3D }) {
  const root = useMemo(() => {
    const g = new T.Group()
    g.add(model)
    if (remote) {
      const marker = new T.Object3D()
      marker.userData = { id: 'remote-player-' + user.id, onInteract() {} }
      g.add(marker)
    }
    return g
  }, [model])
  useFrame(() => {
    if (remote && lab.renderedFeet) root.position.fromArray(lab.renderedFeet)
    else root.position.copy(p)
    if (remote && !review) lab.subject = model
    if (review && model instanceof T.SkinnedMesh) lab.subject = model
    root.updateMatrixWorld(true)
  }, -1)
  return <primitive object={root} />
}
function Probe() {
  const { interactableObjects } = useXRift()
  const { getLocalMovement } = useUsers()
  useFrame(({ scene, camera, gl, advance, setFrameloop }) => {
    if (review && !lab.ready) Object.assign(lab, { scene, camera, gl, advance, setFrameloop })
    if (play && !lab.ready) camera.rotation.set(0, 0, 0)
    lab.pitch = camera.rotation.x
    if (play)
      lab.destination = scene.getObjectByName('stand-B')?.getWorldPosition(new T.Vector3()).toArray() ?? []
    lab.ready = true
    const actions = [...interactableObjects].filter((o) => o.userData.enabled)
    lab.actions = actions.map((o) => o.userData.id)
    lab.press = (id: string) => {
      const action = actions.find((o) => o.userData.id === 'petal-transit:' + id)
      action?.userData.onInteract()
      return !!action
    }
    const movement = getLocalMovement()
    lab.grounded = movement.isGrounded
    const m = movement.position
    const board = scene.getObjectByName('portal-menu-A')
    lab.menu = board ? board.getWorldPosition(new T.Vector3()).toArray() : []
    const ring = scene.getObjectByName('stand-A') as T.Mesh
    lab.progress = ring?.visible ? ring.geometry.drawRange.count / 720 : 0
    lab.feet = [m.x, m.y, m.z]
    const fx =
      scene.getObjectByName('shadow-stream') ??
      scene.getObjectByName('hologram-stream') ??
      scene.getObjectByName('lightning-stream') ??
      scene.getObjectByName('petal-stream')
    lab.fx = fx?.name ?? ''
    lab.pass = fx?.userData.pass ?? ''
    lab.beam = fx?.userData.height ?? 0
    lab.depth = fx?.userData.depth ?? 0
    if (film && params.has('frames') && fx) {
      const shot =
        lab.pass && ((lab.beam > 0.9 && lab.beam < 1.25) || (lab.depth > 0.83 && lab.depth < 1.09))
          ? lab.pass
          : fx.name === 'lightning-stream' && lab.feet[0] < 0
            ? 'strike'
            : ''
      if (shot && !lab.snapshots[shot])
        queueMicrotask(() => {
          lab.snapshots[shot] = gl.domElement.toDataURL('image/png')
        })
    }
    if (play && fx && !lab.active) lab.departures.push(lab.feet.slice())
    lab.active = !!fx
    lab.surface = !!fx?.userData.surface
  })
  return null
}
function Room() {
  return (
    <>
      <hemisphereLight args={['#fff9ff', '#e18dbe', 1.9]} />
      <directionalLight position={[2, 5, 3]} intensity={2.1} />
      <directionalLight position={[-3, 2, -3]} color="#ffbddd" intensity={3} />
      <RigidBody type="fixed">
        <mesh position={[0, -0.055, 0]}>
          <boxGeometry args={[30, 0.1, 30]} />
          <meshBasicMaterial color={film ? '#0b152c' : '#21182f'} />
        </mesh>
      </RigidBody>
      {params.has('blocked') && (
        <RigidBody type="fixed">
          <mesh position={[end[0], 0.8, 0]}>
            <boxGeometry args={[0.7, 1.6, 0.7]} />
            <meshNormalMaterial />
          </mesh>
        </RigidBody>
      )}
      <ItemProvider id="test" placedBy={{ ...owner, isLocalUser: !remote && !card }}>
        <Item
          position={play ? [0, 0, 0] : start}
          destination={params.has('setup') ? undefined : play ? [0, 0, -4] : end}
        />
      </ItemProvider>
      {params.has('two') && (
        <ItemProvider id="second" placedBy={owner}>
          <Item position={[-1.77, 0, -3]} destination={[3, 0, -3]} />
        </ItemProvider>
      )}
      <Probe />
    </>
  )
}
function Studio() {
  const [model, setModel] = useState<T.Object3D>(doll)
  const [error, report] = useState('')
  async function load(file?: File) {
    if (!file) return
    try {
      const gltf = await new GLTFLoader().parseAsync(await file.arrayBuffer(), '')
      const g = gltf.scene
      if (!gltf.parser.json.extensions?.VRMC_vrm) g.rotation.y = Math.PI
      g.updateMatrixWorld(true)
      const box = new T.Box3().setFromObject(g, true)
      const scale = 1.85 / (box.max.y - box.min.y)
      g.scale.multiplyScalar(scale)
      g.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-scale)
      g.position.y = -box.min.y * scale
      setModel(g)
      lab.loads++
      report('')
    } catch {
      report('VRMの読み込みに失敗しました')
    }
  }
  return (
    <main className={card ? 'card' : ''}>
      {!card && (
        <header>
          <span>花移り</span> 転送演出　／　観客視点
        </header>
      )}
      <div className="stage">
        <Canvas
          camera={{
            position: card ? [-1.48, 2.24, 3.56] : film ? [0, 2.86, 5.95] : [0, 2.25, 5.55],
            fov: card ? 36 : 34,
          }}
          onCreated={({ camera }) => camera.lookAt(card ? -1.64 : 0, card ? 0.91 : 1.11, 0)}
          gl={{ antialias: true, preserveDrawingBuffer: review }}
        >
          <color attach="background" args={[film ? '#030518' : '#32162f']} />
          <fog attach="fog" args={[film ? '#030518' : '#32162f', review ? 4.6 : 2.8, 13]} />
          {film && !review && <gridHelper args={[30, 60, 0x243c62, 0x172847]} position-y={-0.002} />}
          {review && !params.has('day') && <Gallery />}
          <Suspense fallback={null}>
            <Physics>
              <XRiftProvider
                baseUrl="/"
                usersImplementation={users}
                teleportImplementation={teleport}
                placementMode={params.has('preview') ? 'preview' : 'placed'}
                instanceEventImplementation={events}
                serverClockImplementation={{
                  now: Date.now,
                  synced: true,
                  uncertainty: 0,
                  timeJumpCount: 0,
                  lastTimeJumpMs: 0,
                }}
                viewpointImplementation={{ viewpoint: 'third-person', getViewpoint: () => 'third-person' }}
              >
                {!params.has('empty') && <Actor model={model} />}
                <Room />
              </XRiftProvider>
            </Physics>
          </Suspense>
        </Canvas>
      </div>
      {!card && (
        <footer>
          <button
            onClick={() => {
              if (!lab.active) void lab.enter()
            }}
          >
            陣に乗る
          </button>
          {['shadow', 'sakura', 'night', 'hologram', 'lightning', 'off'].map((key, i) => (
            <button key={key} onClick={() => lab.press('test:A:' + key)}>
              {['影渡り', '桜', '夜桜', 'ホログラム', '雷', 'なし'][i]}
            </button>
          ))}
          <label>
            VRMを試す
            <input hidden type="file" accept=".vrm" onChange={(e) => load(e.target.files?.[0])} />
          </label>
          <a href="?play&setup">XRift 操作テスト ↗</a>
          <p>{error || '実際のアイテムを使用。移動と参加者をローカルで模擬しています。'}</p>
        </footer>
      )}
    </main>
  )
}
const root = createRoot(document.querySelector('#root')!)
if (play)
  import('@xrift/world-components/dev').then(({ DevEnvironment }) =>
    root.render(
      <XRiftProvider baseUrl="/">
        <DevEnvironment spawnPosition={[params.has('setup') ? 1.15 : 0, 1, 0.92]} shadows={false}>
          <Room />
        </DevEnvironment>
      </XRiftProvider>,
    ),
  )
else root.render(<Studio />)
