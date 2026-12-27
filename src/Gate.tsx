import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as T from 'three'
import { Interactable } from '@xrift/world-components'
import { styles, type StyleId } from './effects/styles'
import { random } from './transit'
import { panel } from './effects/circuit'

// Flat inlaid ornament. All lines, petals and stamens share a single draw.
function ornament() {
  const pos: number[] = [],
    colors: number[] = []
  function tri(a: number[], b: number[], c: number[], ink: string) {
    const color = new T.Color(ink)
    for (const p of [a, b, c]) {
      pos.push(p[0], p[2] ?? 0, p[1])
      colors.push(color.r, color.g, color.b)
    }
  }
  const polar = (a: number, r: number, h: number) => [Math.sin(a) * r, Math.cos(a) * r, h]
  function ring(r: number, w: number, h: number, ink: string, count = 96, gap = 0) {
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * Math.PI) / count,
        b = ((i + 1 - gap) * 2 * Math.PI) / count
      const p = polar(a, r, h),
        q = polar(b, r, h),
        s = polar(a, r + w, h),
        t = polar(b, r + w, h)
      tri(p, q, t, ink)
      tri(p, t, s, ink)
    }
  }
  const gold = '#ffd897',
    rose = '#ff80aa',
    pearl = '#fff3df'
  ring(0.49, 0.065, 0, '#6d284e')
  ring(0.492, 0.006, 0.001, gold)
  ring(0.549, 0.008, 0.001, gold)
  ring(0.516, 0.012, 0.002, pearl, 40, 0.24)
  ring(0.58, 0.004, 0.002, rose)
  ring(0.405, 0.004, 0.002, rose, 60, 0.12)
  ring(0, 0.32, 0.002, '#571f47')
  ring(0.318, 0.008, 0.003, gold)
  for (let i = 0; i < 10; i++) {
    const t = (Math.PI * i) / 5
    const b = polar(t, 0.344, 0.003),
      c = polar(t, 0.482, 0.003)
    tri(b, c, polar(t + 0.064, 0.404, 0.003), gold)
    tri(b, c, polar(t - 0.064, 0.404, 0.003), rose)
    const k = t + Math.PI / 10
    tri(polar(k, 0.56, 0), polar(k - 0.025, 0.593, 0), polar(k, 0.63, 0), pearl)
    tri(polar(k, 0.56, 0), polar(k + 0.025, 0.593, 0), polar(k, 0.63, 0), rose)
  }
  for (let i = 0; i < 5; i++) {
    const angle = (i * 2 * Math.PI) / 5 + Math.PI
    const point = (x: number, y: number, h = 0.005) => [
      x * Math.cos(angle) + y * Math.sin(angle),
      y * Math.cos(angle) - x * Math.sin(angle),
      h,
    ]
    const start = point(0, 0.016)
    for (const sign of [-1, 1]) {
      let last = start
      for (let k = 1; k <= 18; k++) {
        const a = (Math.PI * k) / 18
        const p = point(
          sign * Math.sin(a) * (0.084 + 0.039 * Math.sin(a / 2)),
          0.016 + 0.124 * (1 - Math.cos(a)) + 0.028 * Math.sin(a) * Math.sin(a / 2),
        )
        tri(start, last, p, sign === -1 ? '#ff76a6' : '#ffb8cb')
        last = p
      }
      tri(
        point(0.005 * sign, 0.025, 0.008),
        point(0.02 * sign, 0.114, 0.008),
        point(0.04 * sign, 0.14, 0.008),
        pearl,
      )
    }
  }
  ring(0, 0.039, 0.009, gold, 32)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return geo
}
export type Action = { id: string; text: string; press: () => void }
export function Gate({ glow = false, style = 'sakura' }: { glow?: boolean; style?: StyleId }) {
  return (
    <group position-y={0.018}>
      {style === 'shadow' ? (
        <ShadowPad />
      ) : style === 'hologram' || style === 'lightning' ? (
        <CircuitPad bolt={style === 'lightning'} glow={glow} />
      ) : (
        <BlossomPad style={style} glow={glow} />
      )}
    </group>
  )
}
function ShadowPad() {
  return (
    <group rotation-x={-Math.PI / 2}>
      <mesh>
        <circleGeometry args={[0.567, 72]} />
        <meshBasicMaterial toneMapped={false} color="#1a112b" />
      </mesh>
      <mesh position-z={0.002}>
        <ringGeometry args={[0.554, 0.568, 96]} />
        <meshBasicMaterial toneMapped={false} color="#c2a3ff" />
      </mesh>
      <mesh position-z={0.003}>
        <ringGeometry args={[0.599, 0.604, 96]} />
        <meshBasicMaterial toneMapped={false} color="#9071d7" />
      </mesh>
      <mesh position-z={0.004}>
        <circleGeometry args={[0.34, 64]} />
        <meshBasicMaterial toneMapped={false} color="#dac7ff" />
      </mesh>
      <mesh position={[0.1, 0.088, 0.006]}>
        <circleGeometry args={[0.324, 64]} />
        <meshBasicMaterial toneMapped={false} color="#1a112b" />
      </mesh>
      <mesh position={[0.21, 0.16, 0.008]} scale={[0.055, 0.105, 0.01]}>
        <octahedronGeometry />
        <meshBasicMaterial color="#ede6ff" toneMapped={false} />
      </mesh>
    </group>
  )
}
function CircuitPad({ bolt, glow }: { bolt: boolean; glow: boolean }) {
  const pad = useMemo(() => panel('gate', bolt), [bolt])
  useEffect(() => () => pad.dispose(), [pad])
  useFrame(({ clock }) =>
    pad.light(clock.elapsedTime, glow ? 0.65 : 0.13 + 0.08 * Math.sin(clock.elapsedTime * 2.5), 1),
  )
  return <primitive object={pad.mesh} scale={0.705} />
}
function BlossomPad({ style, glow }: { style: StyleId; glow: boolean }) {
  const parts = useMemo(() => {
    const body = ornament(),
      geo = styles[style].geometry()
    const m = new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false })
    const petals = new T.InstancedMesh(geo, m, 18),
      rng = random(6)
    petals.frustumCulled = false
    const palette = styles[style].palette
    for (let i = 0; i < 18; i++) petals.setColorAt(i, new T.Color(palette[i % palette.length]))
    const angles = Array.from({ length: 18 }, () => rng() * Math.PI * 2)
    return {
      body,
      petals,
      angles,
      dummy: new T.Object3D(),
      dispose() {
        body.dispose()
        petals.dispose()
        geo.dispose()
        m.dispose()
      },
    }
  }, [style])
  useEffect(() => () => parts.dispose(), [parts])
  useFrame(({ clock }) => {
    const { petals, angles, dummy } = parts
    for (let i = 0; i < 18; i++) {
      const u = (i / 18 + clock.elapsedTime * 0.31) % 1,
        a = angles[i] + u * 1.55
      const r = 0.51 + 0.055 * Math.cos(a + u * 5)
      dummy.position.set(r * Math.sin(a), 0.022 + u * (glow ? 1.12 : 0.43), r * Math.cos(a))
      dummy.rotation.set(a + u * 3, 6 * u, a - 5 * u)
      dummy.scale.setScalar((glow ? 0.043 : 0.026) * Math.sin(Math.PI * u))
      dummy.updateMatrix()
      petals.setMatrixAt(i, dummy.matrix)
    }
    petals.instanceMatrix.needsUpdate = true
  })
  return (
    <>
      <mesh geometry={parts.body}>
        <meshBasicMaterial
          color={style === 'night' ? '#b7c6ff' : 'white'}
          side={T.DoubleSide}
          vertexColors
          toneMapped={false}
        />
      </mesh>
      <primitive object={parts.petals} />
    </>
  )
}

// A canvas texture keeps Japanese labels usable without fetching external fonts.
export function Sign({
  text,
  style = 'sakura',
  width = 0.59,
  warm = false,
  round = false,
  action,
}: {
  text: string
  style?: StyleId
  width?: number
  warm?: boolean
  round?: boolean
  action?: Action
}) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = round ? 156 : 768
    c.height = 156
    const g = c.getContext('2d')!
    g.beginPath()
    const holo = style === 'hologram',
      bolt = style === 'lightning'
    const accent = holo ? '#80efff' : bolt ? '#ffdb82' : '#ffbed1'
    const shade = holo ? '#081e3b' : bolt ? '#21194a' : '#301632'
    g.roundRect(5, 5, c.width - 10, 146, holo || bolt ? 22 : 73)
    g.fillStyle = warm ? accent : shade
    g.fill()
    g.lineWidth = 6
    g.strokeStyle = warm ? '#fff2db' : holo || bolt ? accent : '#ffc895'
    g.stroke()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = warm ? shade : holo || bolt ? accent : '#fff0e4'
    g.font = round ? 'bold 100px Georgia, serif' : 'bold 70px "Yu Gothic", sans-serif'
    g.fillText(text, c.width / 2, 81, c.width * 0.88)
    const tex = new T.CanvasTexture(c)
    tex.colorSpace = T.SRGBColorSpace
    return tex
  }, [text, warm, round, style])
  useEffect(() => () => texture.dispose(), [texture])
  const plane = (
    <mesh>
      <planeGeometry args={[width, round ? width : width * 0.203]} />
      <meshBasicMaterial transparent map={texture} toneMapped={false} depthWrite={false} />
    </mesh>
  )
  return action ? (
    <Interactable id={action.id} interactionText={action.text} onInteract={action.press}>
      {plane}
    </Interactable>
  ) : (
    plane
  )
}
