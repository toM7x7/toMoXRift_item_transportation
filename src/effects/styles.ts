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
  // A cupped, asymmetrical blade with two lobes and a cleft at the lip.
  const position: number[] = [],
    rgb: number[] = [],
    index: number[] = []
  const width = [0.02, 0.23, 0.47, 0.6, 0.65, 0.6, 0.5, 0.37]
  const row = [-1, -0.66, -0.29, 0.09, 0.39, 0.67, 0.88, 1]
  for (let j = 0; j < row.length; j++) {
    const u = j / (row.length - 1)
    for (let i = 0; i <= 4; i++) {
      const x = (i - 2) / 2
      const notch = j === 7 ? (i === 2 ? 0.23 : Math.abs(x) === 1 ? 0.04 : 0) : j === 6 && i === 2 ? 0.15 : 0
      position.push(
        x * width[j],
        row[j] - notch,
        0.3 * x * x * Math.sin(u * 2.6) + 0.21 * x * u * u - 0.21 * u * u + 0.05 * Math.abs(x),
      )
      const value = 0.69 + 0.38 * u + 0.12 * x + (i === 2 ? 0.12 : 0)
      rgb.push(value, value * (0.46 + 0.65 * u), value * (0.69 + 0.36 * u))
      if (i && j) {
        const k = 5 * j + i
        index.push(k - 6, k - 5, k, k - 6, k, k - 1)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setIndex(index)
  return geo
}
const sakura: EffectStyle = {
  name: '桜',
  tint: 0xff87b2,
  palette: [0xff9eb8, 0xf85a84, 0xffd5df, 0xfff6e9, 0xffc8b7],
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
    palette: [0xcdabff, 0x9978ff, 0x6be2ff, 0xcdfaff, 0xe593f7],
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
