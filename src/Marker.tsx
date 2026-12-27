import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Grabbable, Interactable, useUsers } from '@xrift/world-components'
import { Group, Vector3 } from 'three'
import { Gate, Sign } from './Gate'
import { validPair, distance, type Point } from './transit'
import type { StyleId } from './effects/styles'

export type Floor = (p: Point, depth?: number) => Point | null

// The marker is in the metre-scaled world-space group, just like both gates.
export function projectMarker(a: Point, p: Point, floor: Floor) {
  const hit = floor(p, 3.5)
  if (!hit) return { hit: null, text: '平らで広い床の上へ' }
  if (!validPair(a, hit))
    return { hit: null, text: distance(a, hit) < 2 ? 'Aから 2 m 以上離す' : 'Aから 100 m 以内へ' }
  return { hit, text: 'B をここに決定' }
}

function Bud({ held }: { held: boolean }) {
  return (
    <group scale={held ? 0.64 : 1}>
      <mesh>
        <torusGeometry args={[0.115, 0.009, 8, 36]} />
        <meshBasicMaterial color="#ffd591" toneMapped={false} />
      </mesh>
      {Array.from({ length: 5 }, (_, i) => (
        <group key={i} rotation-z={(i * Math.PI * 2) / 5}>
          <mesh position-y={0.07} scale={[0.052, 0.078, 0.034]}>
            <sphereGeometry args={[1, 12, 10]} />
            <meshBasicMaterial color={i % 2 ? '#ff77ac' : '#ffadc9'} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh>
        <sphereGeometry args={[0.063, 18, 12]} />
        <meshBasicMaterial color="#5b2445" toneMapped={false} />
      </mesh>
      <group position-z={0.064}>
        <Sign round width={0.118} text="B" />
      </group>
      <mesh position-y={-0.17} scale={[0.021, 0.048, 0.021]}>
        <octahedronGeometry />
        <meshBasicMaterial color="#ffe2aa" toneMapped={false} />
      </mesh>
    </group>
  )
}

interface Props {
  uid: string
  initial: Point
  getA: () => Point
  floor: Floor
  eyeHeight: () => number
  save: (p: Point) => void
  cancel: () => void
  style: StyleId
}
export function Marker({ uid, initial, getA, floor, eyeHeight, save, cancel, style }: Props) {
  const { getLocalMovement } = useUsers()
  const [anchor, setAnchor] = useState<Point>(initial)
  const [hand, hold] = useState<'none' | 'grab' | 'click'>('none')
  const [candidate, pin] = useState<Point | null>(null)
  const [tip, say] = useState('B をつかんで運ぶ')
  const flower = useRef<Group>(null),
    handle = useRef<Group>(null),
    panel = useRef<Group>(null),
    ghost = useRef<Group>(null)
  const yaw = useRef(0),
    mine = useRef(false),
    lastTip = useRef(''),
    next = useRef(0)
  const { world, eye, dir } = useMemo(
    () => ({ world: new Vector3(), eye: new Vector3(), dir: new Vector3() }),
    [],
  )
  const transform = useMemo(
    () => ({ position: { x: anchor[0], y: anchor[1], z: anchor[2] }, rotation: { x: 0, y: 0, z: 0 } }),
    [anchor],
  )
  const moving = hand !== 'none'
  function drop(p: Point) {
    const proposal = projectMarker(getA(), p, floor)
    if (proposal.hit) {
      const [x, y, z] = proposal.hit
      setAnchor([x, y + eyeHeight() * 0.76, z])
      pin(proposal.hit)
    } else {
      // Never strand the handle inside a wall or at the bottom of a void.
      const q = new Vector3().copy(getLocalMovement().position).addScaledVector(dir, 1.08)
      q.y += eyeHeight() - 0.14
      setAnchor(q.toArray())
      pin(null)
    }
    say(proposal.text)
  }
  function confirm() {
    if (!candidate || moving) return
    const hit = floor(candidate)
    if (!hit || distance(hit, candidate) > 0.09 || !validPair(getA(), hit)) {
      pin(null)
      say('床を確認して置き直す')
      return
    }
    if (!floor(getA())) {
      say('A の床を確認してください')
      return
    }
    save(hit)
  }
  function clickCarry() {
    if (hand === 'grab') return
    if (hand === 'click') {
      drop(world.toArray())
      hold('none')
    } else {
      next.current = 0
      lastTip.current = ''
      pin(null)
      hold('click')
    }
  }
  useFrame(({ camera }) => {
    if (!panel.current || !ghost.current || !handle.current) return
    camera.getWorldPosition(eye)
    camera.getWorldDirection(dir)
    dir.y = 0
    if (dir.lengthSq() > 0.001) {
      dir.normalize()
      yaw.current = Math.atan2(-dir.x, -dir.z)
    } else dir.set(-Math.sin(yaw.current), 0, -Math.cos(yaw.current))
    if (hand === 'click') {
      handle.current.position.copy(getLocalMovement().position).addScaledVector(dir, 1.15)
      handle.current.position.y += eyeHeight() - 0.19
    } else handle.current.position.set(0, 0, 0)
    handle.current.getWorldPosition(world)
    if (hand === 'grab' && flower.current) flower.current.getWorldPosition(world)
    else if (hand === 'none') world.fromArray(anchor)
    const facing = Math.atan2(eye.x - world.x, eye.z - world.z)
    if (flower.current && !moving) flower.current.rotation.y = facing
    if (hand === 'click' && flower.current) flower.current.rotation.y = yaw.current
    const label = panel.current
    label.position.copy(world)
    label.rotation.y = facing
    if (moving) {
      label.position.copy(getLocalMovement().position).addScaledVector(dir, 1.15)
      label.position.y += eyeHeight() + (hand === 'grab' ? 0.21 : 0)
      label.rotation.y = yaw.current
    } else if (candidate) {
      label.position.y = candidate[1] + eyeHeight()
    } else label.position.y += 0.275
    // A short-lived, local preview follows the actual hand, with no state broadcasts.
    if (moving) {
      const now = performance.now()
      if (now < next.current) return
      next.current = now + 65
      const proposal = projectMarker(getA(), world.toArray(), floor)
      const msg = proposal.hit ? (hand === 'click' ? '押して仮置き' : '離して仮置き') : proposal.text
      if (lastTip.current !== msg) {
        say(msg)
        lastTip.current = msg
      }
      ghost.current.visible = !!proposal.hit
      if (proposal.hit) ghost.current.position.fromArray(proposal.hit)
    } else {
      ghost.current.visible = !!candidate
      if (candidate) ghost.current.position.fromArray(candidate)
    }
  })
  const back = { id: uid + ':back', text: '設定をやめる', press: cancel }
  const tap = {
    id: uid + ':carry',
    text: hand === 'click' ? 'Bを仮置きする' : 'Bを持って移動する',
    press: clickCarry,
  }
  const confirmAction = { id: uid + ':mark', text: 'Bの位置を確定', press: confirm }
  const bud = (
    <group ref={flower}>
      <Bud held={moving} />
    </group>
  )
  return (
    <>
      <group ref={ghost}>
        <Gate glow style={style} />
      </group>
      <group ref={handle}>
        {hand === 'click' ? (
          bud
        ) : (
          <Grabbable
            id={uid + ':marker'}
            sync={false}
            transform={transform}
            onGrab={(e) => {
              if (e.isMine) {
                mine.current = true
                next.current = 0
                lastTip.current = ''
                hold('grab')
              }
            }}
            onMove={(pose) => {
              if (mine.current) drop([pose.position.x, pose.position.y, pose.position.z])
            }}
            onRelease={(e) => {
              if (e.isMine) {
                mine.current = false
                hold('none')
              }
            }}
          >
            {bud}
            <mesh>
              <sphereGeometry args={[0.16, 12, 10]} />
              <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
            </mesh>
          </Grabbable>
        )}
        {!moving && (
          <group position={anchor}>
            <Interactable id={tap.id} interactionText={tap.text} onInteract={tap.press}>
              <mesh>
                <sphereGeometry args={[0.165, 12, 10]} />
                <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
              </mesh>
            </Interactable>
          </group>
        )}
      </group>
      <group ref={panel}>
        <Sign
          text={tip}
          width={0.54}
          warm={!!candidate || hand === 'click'}
          action={
            moving
              ? hand === 'click'
                ? tap
                : undefined
              : candidate
                ? confirmAction
                : { ...tap, id: uid + ':pick' }
          }
        />
        {!moving && (
          <group position-y={candidate ? -0.15 : -0.55}>
            <Sign text="やめる" width={0.36} action={back} />
          </group>
        )}
      </group>
    </>
  )
}
