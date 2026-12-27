import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as T from 'three'
import { Interactable } from '@xrift/world-components'
import { styles, type StyleId } from './effects/styles'
import type { Side } from './transit'
import type { makeDwell } from './dwell'

const modes: StyleId[] = ['shadow', 'hologram', 'lightning', 'sakura', 'night', 'off']
const width = 0.84,
  height = 0.72
const inks: Record<StyleId, string> = {
  shadow: '#c8b2ff',
  sakura: '#ffb7cf',
  night: '#abaaff',
  hologram: '#84efff',
  lightning: '#ffdb84',
  off: '#deeaf6',
}
interface Props {
  uid: string
  side: Side
  owner: boolean
  ready: boolean
  style: StyleId
  notice: string
  choose: (s: StyleId) => void
  setup: () => void
}
function face({ side, owner, ready, style, notice }: Props) {
  const c = document.createElement('canvas')
  c.width = 840
  c.height = 720
  const g = c.getContext('2d')!
  const accent = inks[style]
  function rect(x: number, y: number, w: number, h: number, r: number, fill: string) {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    g.fillStyle = fill
    g.fill()
  }
  function label(s: string, x: number, y: number, size: number, color: string, max = 740) {
    g.font = 'bold ' + size + 'px "Yu Gothic", sans-serif'
    g.fillStyle = color
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(s, x, y, max)
  }
  const h = owner && ready ? 716 : owner ? 333 : 192
  rect(2, 2, 836, h, 43, accent)
  rect(7, 7, 826, h - 10, 38, '#0f1124')
  label(side === 'A' ? 'A   →   B' : 'B   →   A', 160, 67, 52, accent, 256)
  label(ready ? '陣の上で3秒' : 'B地点の設定', 543, 67, 51, '#f7f6ff', 464)
  label(
    notice || (ready ? '演出　' + styles[style].name : '設置者がBの花を運んでください'),
    420,
    146,
    38,
    notice ? '#ffada1' : accent,
  )
  if (owner) {
    if (ready)
      modes.forEach((key, i) => {
        const x = 32 + (i % 2) * 394,
          y = 203 + Math.floor(i / 2) * 121
        const selected = key === style
        rect(x, y, 382, 108, 21, selected ? accent : '#24283d')
        label(styles[key].name, x + 191, y + 56, 48, selected ? '#151326' : '#f8f8ff', 340)
      })
    const y = ready ? 585 : 202
    rect(32, y, 776, 104, 19, ready ? '#33334a' : accent)
    label(ready ? 'B を置き直す' : 'B の目印を出す', 420, y + 54, 44, ready ? '#ffffff' : '#19152e')
  }
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}
// The two faces share a texture. Pick targets occupy the same rectangles
// on both sides, so no button follows an avatar's head or gaze.
export function PortalMenu(props: Props) {
  const { uid, side, style, ready, notice, owner, setup, choose } = props
  const tex = useMemo(() => face(props), [side, style, ready, notice, owner])
  useEffect(() => () => tex.dispose(), [tex])
  function target(id: string, text: string, press: () => void, x: number, y: number, w: number, h: number) {
    return (
      <Interactable key={id} id={uid + ':' + side + ':' + id} interactionText={text} onInteract={press}>
        {[1, -1].map((dir) => (
          <mesh key={dir} position={[x * dir, y, dir * 0.006]} rotation-y={dir === 1 ? 0 : Math.PI}>
            <planeGeometry args={[w, h]} />
            <meshBasicMaterial depthWrite={false} colorWrite={false} transparent opacity={0} />
          </mesh>
        ))}
      </Interactable>
    )
  }
  return (
    <group name={'portal-menu-' + side} position={[0, ready ? 1.205 : 1.33, 0]}>
      {[1, -1].map((dir) => (
        <mesh key={dir} position-z={dir * 0.004} rotation-y={dir === 1 ? 0 : Math.PI}>
          <planeGeometry args={[width, height]} />
          <meshBasicMaterial map={tex} toneMapped={false} transparent alphaTest={0.04} />
        </mesh>
      ))}
      {owner &&
        ready &&
        modes.map((key, i) =>
          target(
            key,
            '演出　' + styles[key].name,
            () => choose(key),
            i % 2 ? 0.197 : -0.197,
            0.103 - Math.floor(i / 2) * 0.121,
            0.382,
            0.108,
          ),
        )}
      {owner &&
        target(
          'setup',
          ready ? 'B を置き直す' : 'B の目印を出す',
          setup,
          0,
          ready ? -0.277 : 0.106,
          0.776,
          0.104,
        )}
    </group>
  )
}

export function Countdown({
  side,
  meter,
  style,
}: {
  side: Side
  meter: ReturnType<typeof makeDwell>['meter']
  style: StyleId
}) {
  const arc = useRef<T.Mesh<T.RingGeometry>>(null)
  useFrame(() => {
    if (!arc.current) return
    const fraction = meter.side === side ? meter.progress : 0
    arc.current.visible = fraction > 0
    arc.current.geometry.setDrawRange(0, Math.ceil(120 * fraction) * 6)
  })
  return (
    <mesh name={'stand-' + side} ref={arc} rotation-x={-Math.PI / 2} position-y={0.037} renderOrder={6}>
      <ringGeometry args={[0.653, 0.688, 120, 1, Math.PI / 2]} />
      <meshBasicMaterial color={inks[style]} toneMapped={false} side={T.DoubleSide} />
    </mesh>
  )
}
