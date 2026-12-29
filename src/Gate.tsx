import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as T from 'three'
import { Interactable } from '@xrift/world-components'
import { styles, type StyleId } from './effects/styles'
import { random } from './transit'
import { panel } from './effects/circuit'

// Bake the engraving once per pad. Mipmaps keep oblique, sub-pixel lines
// stable without stacking coplanar geometry or relying on scene lighting.
function seal(style: StyleId) {
  const shadow = style === 'shadow',
    night = style === 'night',
    off = style === 'off'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 640
  const g = canvas.getContext('2d')!
  g.translate(320, 320)
  const gold = shadow ? '#c4abff' : night ? '#b8eaff' : off ? '#d5dee8' : '#ffd69d'
  const ink = shadow ? '#100921' : night ? '#101037' : off ? '#213046' : '#4a112f'
  const accent = shadow ? '#7954d9' : night ? '#9482ff' : off ? '#7385a4' : '#ef6f99'
  const light = night ? '#cefaff' : shadow ? '#eee4ff' : '#fff1df'
  const ring = (r: number, width: number, c: string, a = 0, b = 2 * Math.PI) => {
    g.strokeStyle = c
    g.lineWidth = width
    g.beginPath()
    g.arc(0, 0, r, a, b)
    g.stroke()
  }
  const ray = (y: number, w: number, h: number, color: string) => {
    g.fillStyle = color
    g.beginPath()
    g.moveTo(0, y - h)
    g.lineTo(w, y)
    g.lineTo(0, y + h)
    g.lineTo(-w, y)
    g.closePath()
    g.fill()
  }
  const tint = g.createRadialGradient(0, 0, 0, 0, 0, 317)
  tint.addColorStop(0, accent + '69')
  tint.addColorStop(0.56, ink + 'd8')
  tint.addColorStop(0.77, ink + 'f6')
  tint.addColorStop(0.82, accent + '5c')
  tint.addColorStop(1, accent + '00')
  g.fillStyle = tint
  g.fillRect(-320, -320, 640, 640)
  g.shadowColor = accent
  g.shadowBlur = 13
  ring(249, 7, accent)
  ring(258, 2.4, gold)
  ring(214, 3, gold + 'd9')
  g.shadowBlur = 0
  for (let i = 0; i < 10; i++) {
    g.save()
    g.rotate((i * Math.PI) / 5)
    ring(273, 2, accent, 0.066, 0.562)
    ring(232, 4, light, 0.086, 0.24)
    ring(232, 4, light, 0.388, 0.542)
    ray(232, 7, 17, gold)
    ray(270, 8, 19, light)
    ray(298, 3, 5, gold)
    g.rotate(Math.PI / 10)
    ray(232, 4, 7, accent)
    g.restore()
  }
  if (shadow) {
    g.fillStyle = '#090417'
    g.beginPath()
    g.arc(0, 0, 206, 0, 2 * Math.PI)
    g.fill()
    const moon = g.createLinearGradient(-125, 115, 40, -150)
    moon.addColorStop(0, '#7c59da')
    moon.addColorStop(0.52, gold)
    moon.addColorStop(1, light)
    g.fillStyle = moon
    g.beginPath()
    g.arc(-8, 0, 153, 0, 2 * Math.PI)
    g.fill()
    g.fillStyle = '#090417'
    g.beginPath()
    g.arc(38, -41, 148, 0, 2 * Math.PI)
    g.fill()
    g.save()
    g.translate(34, -23)
    for (const [x, y, w] of [
      [0, 0, 17],
      [-71, -47, 6],
      [53, 60, 7],
      [47, -86, 4],
      [-49, 68, 4],
    ]) {
      g.save()
      g.translate(x, y)
      ray(0, w, w * 3, light)
      g.rotate(Math.PI / 2)
      ray(0, w * 0.62, w * 2, gold)
      g.restore()
    }
    g.restore()
    ring(178, 2, accent, 0.03, 3.47)
  } else if (!off) {
    const petal = g.createLinearGradient(0, 12, 0, 181)
    petal.addColorStop(0, accent)
    petal.addColorStop(0.72, night ? '#bd9bff' : '#ffabbc')
    petal.addColorStop(1, light)
    for (let i = 0; i < 5; i++) {
      g.rotate((Math.PI * 2) / 5)
      g.fillStyle = petal
      g.beginPath()
      g.moveTo(0, 20)
      g.bezierCurveTo(-34, 51, -108, 141, -18, 179)
      g.quadraticCurveTo(-6, 173, 0, 151)
      g.quadraticCurveTo(8, 171, 21, 177)
      g.bezierCurveTo(94, 140, 49, 71, 0, 20)
      g.fill()
      ray(99, 3.5, 51, light)
      g.save()
      g.rotate(Math.PI / 5)
      ray(153, 12, 41, gold)
      ray(153, 5, 21, ink)
      ray(95, 3, 6, light)
      g.restore()
    }
    ring(20, 22, ink)
    ring(17, 7, gold)
    ring(4, 8, light)
  } else {
    ring(132, 6, light, 0.6, Math.PI * 2 - 0.6)
    ray(0, 15, 42, gold)
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
function Crest({ style }: { style: StyleId }) {
  const map = useMemo(() => seal(style), [style])
  useEffect(() => () => map.dispose(), [map])
  return (
    <mesh rotation-x={-Math.PI / 2} renderOrder={1}>
      <planeGeometry args={[1.44, 1.44]} />
      <meshBasicMaterial transparent map={map} toneMapped={false} depthWrite={false} />
    </mesh>
  )
}
export type Action = { id: string; text: string; press: () => void }
export function Gate({ glow = false, style = 'sakura' }: { glow?: boolean; style?: StyleId }) {
  return (
    <group position-y={0.018}>
      {style === 'shadow' || style === 'off' ? (
        <Crest style={style} />
      ) : style === 'hologram' || style === 'lightning' ? (
        <CircuitPad bolt={style === 'lightning'} glow={glow} />
      ) : (
        <BlossomPad style={style} glow={glow} />
      )}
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
    const geo = styles[style].geometry()
    const m = new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false, vertexColors: true })
    const petals = new T.InstancedMesh(geo, m, 18),
      rng = random(6)
    petals.frustumCulled = false
    const palette = styles[style].palette
    for (let i = 0; i < 18; i++) petals.setColorAt(i, new T.Color(palette[i % palette.length]))
    const angles = Array.from({ length: 18 }, () => rng() * Math.PI * 2)
    return {
      petals,
      angles,
      dummy: new T.Object3D(),
      dispose() {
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
      <Crest style={style} />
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
