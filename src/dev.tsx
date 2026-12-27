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
import './studio.css'

const params = new URLSearchParams(location.search),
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

// Original stand-in, with an actual skeleton and three skin weights / body regions.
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
  const hair = '#392547',
    pink = '#e54878',
    cream = '#ffe9cf',
    gold = '#f9bb5b'
  ball(0, 1.43, -0.086, 0.31, 0.32, 0.27, hair, 1)
  ball(0, 1.405, 0.025, 0.257, 0.252, 0.235, cream, 1)
  ball(-0.13, 1.58, 0.156, 0.19, 0.09, 0.105, hair, 1, 0.56)
  ball(0.12, 1.58, 0.156, 0.17, 0.092, 0.11, hair, 1, -0.58)
  ball(-0.21, 1.71, -0.04, 0.135, 0.137, 0.135, hair, 1)
  ball(-0.225, 1.629, 0.04, 0.105, 0.044, 0.121, pink, 1)
  for (const k of [-1, 1]) {
    ball(0.105 * k, 1.395, 0.243, 0.019, 0.039, 0.014, hair, 1)
    ball(0.16 * k, 1.338, 0.196, 0.037, 0.014, 0.015, '#fc9b9f', 1)
    ball(0.241 * k, 1.337, 0.047, 0.05, 0.15, 0.1, hair, 1)
    ball(0.094 * k, 0.323, 0, 0.065, 0.248, 0.068, cream)
    ball(0.097 * k, 0.071, 0.045, 0.085, 0.064, 0.135, hair)
    ball(0.097 * k, 0.102, 0.09, 0.089, 0.04, 0.05, pink)
    const angle = k === 1 ? -0.83 : 0.9
    part(new T.CylinderGeometry(0.079, 0.142, 0.41, 24), 0.303 * k, 1.059, 0, pink, k === 1 ? 2 : 0, angle)
    ball(0.516 * k, 1.233, 0.012, 0.064, 0.097, 0.076, cream, k === 1 ? 2 : 0, angle)
  }
  part(new T.CylinderGeometry(0.167, 0.108, 0.323, 30), 0, 1.061, 0, pink)
  part(new T.CylinderGeometry(0.12, 0.274, 0.421, 36), 0, 0.681, 0, '#f77091')
  part(new T.CylinderGeometry(0.141, 0.131, 0.123, 36), 0, 0.917, 0, hair)
  part(new T.CylinderGeometry(0.143, 0.142, 0.027, 36), 0, 0.915, 0, gold)
  ball(0, 0.915, 0.151, 0.045, 0.045, 0.018, gold)
  ball(0, 1.19, 0, 0.18, 0.06, 0.17, '#fff3e8')
  for (let i = 0; i < 5; i++)
    ball(
      0.263 + 0.058 * Math.cos(i * 1.256),
      1.557 + 0.058 * Math.sin(i * 1.256),
      0.164,
      0.044,
      0.044,
      0.032,
      '#ff7897',
      1,
    )
  ball(0.263, 1.557, 0.189, 0.032, 0.032, 0.026, gold, 1)
  const mesh = new T.SkinnedMesh(
    mergeGeometries(geometry)!,
    new T.MeshStandardMaterial({ vertexColors: true }),
  )
  const hips = new T.Bone(),
    head = new T.Bone(),
    arm = new T.Bone()
  hips.name = 'hips'
  head.name = 'head'
  arm.name = 'arm'
  hips.position.y = 0.86
  head.position.y = 0.57
  arm.position.set(0.15, 0.36, 0)
  hips.add(head, arm)
  mesh.add(hips)
  mesh.bind(new T.Skeleton([hips, head, arm]))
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
    if (remote) lab.subject = model
    root.updateMatrixWorld(true)
  }, -1)
  return <primitive object={root} />
}
function Probe() {
  const { interactableObjects } = useXRift()
  const { getLocalMovement } = useUsers()
  useFrame(({ scene, camera, gl }) => {
    if (play && !lab.ready) camera.rotation.set(0, 0, 0)
    lab.pitch = camera.rotation.x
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
          gl={{ antialias: true }}
        >
          <color attach="background" args={[film ? '#030518' : '#32162f']} />
          <fog attach="fog" args={[film ? '#030518' : '#32162f', 2.8, 13]} />
          {film && <gridHelper args={[30, 60, 0x243c62, 0x172847]} position-y={-0.002} />}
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
