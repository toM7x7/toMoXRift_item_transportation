import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import {
  ServerClockContext,
  ViewpointContext,
  useInstanceEvent,
  useInstanceState,
  useItem,
  usePlacementState,
  useTeleport,
  useUsers,
} from '@xrift/world-components'
import { Group, Vector3 } from 'three'
import { Marker } from './Marker'
import { PortalMenu, Countdown } from './PortalMenu'
import { makeDwell } from './dwell.ts'
import { validStyle, type StyleId } from './effects/styles'
import { Gate } from './Gate'
import { createFlight, isBusy, type Actor, type Flight } from './flight'
import {
  distance,
  keyFor,
  near,
  point,
  ticket,
  timing,
  validPair,
  type Point,
  type Side,
  type Ticket,
} from './transit'

export interface ItemProps {
  position?: Point
  rotation?: Point
  scale?: number
  /** Optional absolute second endpoint for world-embedded items. */
  destination?: Point
}
export function Item({ position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, destination }: ItemProps) {
  const { id, placedBy } = useItem(),
    preview = usePlacementState().mode === 'preview'
  return (
    <group position={position} rotation={rotation} scale={scale}>
      {preview || !id ? (
        <Gate />
      ) : (
        <Placed key={id} uid={keyFor(id)} owner={!!placedBy?.isLocalUser} initial={destination} />
      )}
    </group>
  )
}

function Placed({ uid, owner, initial }: { uid: string; owner: boolean; initial?: Point }) {
  const users = useUsers(),
    scene = useThree((s) => s.scene)
  const { teleport } = useTeleport(),
    clock = useContext(ServerClockContext),
    view = useContext(ViewpointContext)
  const { world, rapier } = useRapier()
  const [saved, save] = useInstanceState<Point | null>(uid + ':exit', initial ?? null)
  const destination = point(saved) ? saved : null
  const [choice, selectStyle] = useInstanceState<StyleId>(uid + ':style', 'sakura')
  const style = validStyle(choice) ? choice : 'sakura'
  const dwell = useMemo(makeDwell, [])
  const [editing, edit] = useState<Point | null>(null),
    [notice, show] = useState('')
  const gateA = useRef<Group>(null),
    base = useRef<Group>(null),
    space = useRef<Group>(null),
    cameraRef = useThree((s) => s.camera)
  const menuA = useRef<Group>(null),
    menuB = useRef<Group>(null),
    exit = useRef<Group>(null)
  const scratch = useMemo(
    () => ({
      foot: new Vector3(),
      dir: new Vector3(),
      a: new Vector3(),

      capsule: new rapier.Capsule(0.4, 0.4),
    }),
    [rapier],
  )
  const flights = useRef(new Map<string, Flight>()).current
  const seen = useRef(new Map<string, number>()).current
  const until = useRef(0),
    cooldown = useRef(0)
  const notify = (s: string) => {
    show(s)
    until.current = performance.now() + 2200
  }
  useEffect(
    () => () => {
      for (const f of flights.values()) f.dispose()
      flights.clear()
    },
    [flights],
  )
  useEffect(() => {
    if (!owner) edit(null)
  }, [owner])
  const getA = () => base.current!.getWorldPosition(scratch.a).toArray()
  const localID = users.localUser?.id
  useEffect(() => dwell.reset(), [style, localID, editing, dwell])
  const getActor = (id: string): Actor | null => {
    const local = id === localID
    const m = local ? users.getLocalMovement() : users.getMovement(id)
    if (!m?.position) return null
    const feet: Point = [m.position.x, m.position.y, m.position.z]
    if (!point(feet)) return null
    const h = (local ? users.getLocalAvatarHeight?.() : users.getAvatarHeight?.(id))?.height
    const height = h && Number.isFinite(h) ? Math.min(5, Math.max(0.35, h)) : 1.6
    return {
      id,
      local,
      feet,
      height,
      first: local && (!!m.isInVR || !!m.vrTracking || view?.getViewpoint() !== 'third-person'),
    }
  }
  // Probe the fixed scenery, not other players or triggers. A must be placed on a floor.
  function landing(p: Point, depth = 0.68): Point | null {
    const [x, y, z] = p
    const flags = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS
    const hit = world.castRayAndGetNormal(
      new rapier.Ray({ x, y: y + 0.33, z }, { x: 0, y: -1, z: 0 }),
      depth,
      true,
      flags,
    )
    if (!hit || hit.normal.y < 0.8) return null
    const floor = y + 0.33 - hit.timeOfImpact
    if (
      world.intersectionWithShape(
        { x, y: floor + 0.865, z },
        { x: 0, y: 0, z: 0, w: 1 },
        scratch.capsule,
        flags,
      )
    )
      return null
    return [x, floor, z]
  }
  const eyeHeight = () => Math.min(2.6, Math.max(0.48, users.getLocalAvatarHeight?.()?.eyeHeight ?? 1.44))
  const direction = () => {
    const dir = cameraRef.getWorldDirection(scratch.dir)
    dir.y = 0
    return dir.lengthSq() > 0.001 ? dir.normalize() : dir.set(0, 0, -1)
  }
  function configure() {
    if (!owner || !base.current || flights.size || editing || !localID) return
    const actor = getActor(localID)
    if (!actor) return
    const a = getA()
    if (!landing(a)) return notify('Aを広い床に置いてください')
    const first = new Vector3(...actor.feet).addScaledVector(direction(), 1.12)
    first.y += eyeHeight() - 0.025
    show('')
    edit(first.toArray())
  }
  function confirm(b: Point) {
    if (!owner || !editing || !base.current || !validPair(getA(), b)) return
    if (flights.size) return notify('転送後にもう一度押してください')
    save(b)
    show('')
    edit(null)
  }
  function drop(id: string) {
    flights.get(id)?.dispose()
    flights.delete(id)
  }
  function begin(actor: Actor, msg: Ticket, age: number) {
    if (!base.current || isBusy(scene, actor.id) || flights.size >= 6) return false
    const a = getA(),
      b = destination
    if (!validPair(a, b)) return false
    const from = msg.side === 'A' ? a : b,
      to = msg.side === 'A' ? b : a
    const plan = timing(distance(from, to), msg.style)
    if (age >= plan.end * 1000) return false
    if (!near(actor.feet, from) && !(age >= (plan.jump - 0.08) * 1000 && near(actor.feet, to))) return false
    // A missing remote marker must not make a nearby remote the "only local" rig.
    const crowded =
      actor.local &&
      users.remoteUsers.some((u) => {
        const other = getActor(u.id)
        return !!other && distance(other.feet, actor.feet) < 0.9
      })
    flights.set(actor.id, createFlight(scene, actor, from, to, msg, age, !crowded))
    return true
  }
  const emit = useInstanceEvent<Ticket>(uid + ':travel', ({ senderId, timestamp, payload }) => {
    if (!senderId || senderId === localID || !ticket(payload) || !Number.isFinite(timestamp)) return
    const token = senderId + ':' + payload.seed
    const now = performance.now()
    if (payload.kind === 'stop') {
      if (flights.get(senderId)?.msg.seed === payload.seed) drop(senderId)
      seen.set(token, now)
      return
    }
    if (seen.has(token) || !users.remoteUsers.some((u) => u.id === senderId)) return
    const actor = getActor(senderId)
    if (!actor) return
    const age = clock?.synced ? Math.max(0, clock.now() - timestamp) : 0
    if (age > 3600) return
    if (begin(actor, payload, age)) seen.set(token, now)
  })
  const send = (msg: Ticket) => {
    // Movement is already synced by XRift. There is no visual to send in this mode.
    if (msg.style === 'off') return
    try {
      emit(msg)
    } catch {
      console.warn('[花移り] 演出の通知を送れませんでした')
    }
  }
  function depart(side: Side) {
    if (
      !base.current ||
      !localID ||
      editing ||
      performance.now() < cooldown.current ||
      isBusy(scene, localID)
    )
      return
    const a = getA(),
      b = destination,
      actor = getActor(localID)
    if (!actor) return
    if (!validPair(a, b)) return notify('設置者がBを設定してください')
    if (!near(actor.feet, side === 'A' ? a : b)) return notify('転送陣に近づいてください')
    if (!landing(side === 'A' ? b : a)) return notify('行き先の床や障害物を確認')
    const msg: Ticket = { side, style, seed: Math.floor(Math.random() * 4294967296), kind: 'begin' }
    if (begin(actor, msg, 0)) {
      show('')
      send(msg)
    }
  }
  useFrame(({ camera }) => {
    if (!base.current || !space.current) return
    const a = getA(),
      now = performance.now()
    // Gates, UI and particles use metres even under a transformed placement parent.
    space.current.matrix.copy(base.current.matrixWorld).invert()
    space.current.matrixWorldNeedsUpdate = true
    const origin = scratch.a
    const m = users.getLocalMovement()
    const foot = scratch.foot.copy(m.position)
    gateA.current?.position.copy(origin)
    const at = foot.toArray()
    const ready = validPair(a, destination)
    if (exit.current) exit.current.visible = ready
    // Metre offsets are measured from the gates. The panel position never
    // depends on the viewer, including in third person and in VR.
    if (menuA.current) locatePanel(menuA.current, ready && destination[0] - a[0] < -3.2 ? -1 : 1)
    if (menuB.current && ready) locatePanel(menuB.current, destination[0] - a[0] > 3.2 ? -1 : 1)
    const busy = !!localID && isBusy(scene, localID)
    const supported = m.isGrounded && !m.isJumping
    const request = dwell.tick(
      now,
      at,
      a,
      ready && !editing && localID ? destination : null,
      supported,
      busy,
      m.horizontalSpeed,
    )
    if (notice && now > until.current) show('')
    if (seen.size) for (const [k, t] of seen) if (now - t > 8000) seen.delete(k)
    for (const [id, f] of flights) {
      const actor = getActor(id)
      const stable =
        destination &&
        distance(a, f.msg.side === 'A' ? f.from : f.to) < 0.035 &&
        distance(destination, f.msg.side === 'A' ? f.to : f.from) < 0.035
      let action: ReturnType<Flight['frame']> = 'cancel'
      try {
        if (actor && stable && actor.local === f.local) action = f.frame(now, actor.feet, actor.first, camera)
        if (action === 'jump' && f.local) {
          const landingPoint = landing(f.to)
          if (landingPoint)
            teleport({ position: [landingPoint[0], landingPoint[1] + 0.025, landingPoint[2]] })
          else action = 'cancel'
        }
      } catch {
        action = 'cancel'
      }
      if (action === 'cancel' || action === 'stop') {
        drop(id)
        if (f.local) {
          cooldown.current = now + 400
          if (action === 'cancel') {
            send({ ...f.msg, kind: 'stop' })
            notify('転送を中止しました')
          }
        }
      }
    }
    // The new flight advances on the next frame, after its start timestamp.
    if (request) depart(request)
  })
  function locatePanel(g: Group, dir: number) {
    g.position.set(dir * 1.15, 0, -0.135)
    g.rotation.y = -dir * 0.42
  }
  function choose(mode: StyleId) {
    if (!owner || editing || flights.size) return
    dwell.reset()
    selectStyle(mode)
    show('')
  }
  const controls = (side: Side) =>
    !editing && (
      <group ref={side === 'A' ? menuA : menuB}>
        <PortalMenu
          uid={uid}
          side={side}
          owner={owner}
          style={style}
          ready={!!destination}
          setup={configure}
          choose={choose}
          notice={notice}
        />
      </group>
    )
  return (
    <group ref={base}>
      <group ref={space} matrixAutoUpdate={false}>
        <group ref={gateA}>
          <Gate style={style} glow={!destination} />
          <Countdown side="A" style={style} meter={dwell.meter} />
          {controls('A')}
        </group>
        {destination && (
          <group ref={exit} position={destination}>
            <Gate style={style} />
            <Countdown side="B" style={style} meter={dwell.meter} />
            {controls('B')}
          </group>
        )}
        {editing && owner && (
          <Marker
            initial={editing}
            uid={uid}
            getA={getA}
            floor={landing}
            style={style}
            eyeHeight={eyeHeight}
            save={confirm}
            cancel={() => {
              edit(null)
              show('')
            }}
          />
        )}
      </group>
    </group>
  )
}
