import * as T from 'three'

// Styles are local definitions. Only their stable ID crosses the wire.
export type EffectStyle = {
  name: string
  tint: number
  palette: readonly number[]
  geometry: () => T.BufferGeometry
  count: { first: number; observer: number }
  motion: { rise: number; flutter: number; turn: number }
}
export function petalGeometry() {
  const shape = new T.Shape()
  shape.moveTo(0, -1)
  shape.bezierCurveTo(-0.96, -0.15, -0.69, 1.52, 0, 0.77)
  shape.bezierCurveTo(0.69, 1.52, 0.96, -0.15, 0, -1)
  const geo = new T.ShapeGeometry(shape, 5)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.45 * pos.getX(i) ** 2 + 0.15 * pos.getY(i) ** 2)
  geo.computeVertexNormals()
  return geo
}
const sakura: EffectStyle = {
  name: '桜',
  tint: 0xff87b2,
  palette: [0xff88b1, 0xff598a, 0xffcade, 0xffefef, 0xff9bc3],
  geometry: petalGeometry,
  count: { first: 170, observer: 420 },
  motion: { rise: 1, flutter: 1, turn: 1 },
}
export const styles = {
  sakura,
  night: {
    ...sakura,
    name: '夜桜',
    tint: 0xbea4ff,
    palette: [0xcca9ff, 0x9075ff, 0x92dfff, 0xffe8fc, 0xf59aff],
    motion: { rise: 0.72, flutter: 1.24, turn: 0.72 },
  },
  off: { ...sakura, name: 'なし' },
  hologram: { ...sakura, name: 'ホログラム', tint: 0x5aedff },
  lightning: { ...sakura, name: '雷', tint: 0xffdb82 },
  shadow: { ...sakura, name: '影渡り', tint: 0xc3a9ff },
} satisfies Record<string, EffectStyle>
export type StyleId = keyof typeof styles
export const validStyle = (s: unknown): s is StyleId => typeof s === 'string' && Object.hasOwn(styles, s)
const order = Object.keys(styles) as StyleId[]
export const nextStyle = (s: StyleId) => order[(order.indexOf(s) + 1) % order.length]
