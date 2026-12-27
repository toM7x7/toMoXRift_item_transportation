import { validStyle, type StyleId } from './effects/styles.ts'
export type Point = [number, number, number]
export type Side = 'A' | 'B'
export type Ticket = { side: Side; seed: number; kind: 'begin' | 'stop'; style?: StyleId }
export const keyFor = (id: string) => 'petal-transit:' + id
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const point = (a: unknown): a is Point =>
  Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)
export function validPair(a: Point, b: unknown): b is Point {
  if (!point(a) || !point(b)) return false
  const d = distance(a, b)
  return d >= 2 && d <= 100
}
export const near = (p: Point, at: Point) =>
  Math.abs(p[1] - at[1]) < 0.48 && Math.hypot(p[0] - at[0], p[2] - at[2]) <= 1.28
export function ticket(t: unknown): t is Ticket {
  if (!t || typeof t !== 'object') return false
  const x = t as Ticket
  return (
    (x.side === 'A' || x.side === 'B') &&
    (x.kind === 'begin' || x.kind === 'stop') &&
    (x.style === undefined || validStyle(x.style)) &&
    Number.isSafeInteger(x.seed) &&
    x.seed >= 0 &&
    x.seed <= 0xffffffff
  )
}
export function timing(meters: number, style: StyleId = 'sakura') {
  if (style === 'shadow') return { jump: 1.36, rebuild: 1.57, end: 3.02 }
  if (style === 'hologram') return { jump: 1.22, rebuild: 1.36, end: 2.56 }
  if (style === 'lightning') return { jump: 0.32, rebuild: 0.43, end: 0.94 }
  if (style === 'off') return { jump: 0, rebuild: 0, end: 0.18 }
  const extra = Math.min(1.4, Math.max(0, meters - 4) * 0.045)
  return { jump: 1.1 + extra * 0.5, rebuild: 1.3 + extra, end: 2.2 + extra }
}
export type Timing = ReturnType<typeof timing>
export type Travel = { sent: boolean; arrived: boolean; lag: number; previous: number }
export function init(): Travel {
  return { sent: false, arrived: false, lag: 0, previous: 0 }
}
// Monotonic elapsed seconds. Never execute a missed jump on tab resume.
// Only the original actor has authority to move. Arrival is observed, not assumed.
export function step(
  s: Travel,
  t: number,
  plan: Timing,
  local: boolean,
  atSource: boolean,
  atDestination: boolean,
) {
  if (!Number.isFinite(t) || t < 0 || t < s.previous || t > plan.end + 1) return 'stop'
  s.previous = t
  if (local && !s.sent) {
    if (!atSource || t > plan.jump + 0.35) return 'cancel'
    if (t >= plan.jump) {
      s.sent = true
      return 'jump'
    }
  } else if (!local && !s.arrived && !atSource && !atDestination && t < plan.jump - 0.2) return 'stop'
  if ((s.sent || !local) && atDestination) {
    // Never skip the feet when the position update landed between two slow frames.
    if (!s.arrived && s.lag > 0) s.lag = Math.max(s.lag, t - plan.rebuild)
    s.arrived = true
  }
  if (!s.arrived && t > plan.rebuild) {
    if (t > plan.rebuild + 0.75) return local ? 'cancel' : 'stop'
    s.lag = t - plan.rebuild
  }
  if (s.arrived && !atDestination) return 'stop'
  return t - s.lag >= plan.end ? 'stop' : 'play'
}
export function random(seed: number) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export const clamp = (x: number) => Math.max(0, Math.min(1, x))
export const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
export const threshold = (y: number, x: number, z: number) =>
  y + 0.07 * Math.sin(13 * x + 7 * z) + 0.022 * Math.sin(47 * x - 27 * z)
export const departure = (y: number, height: number) => 0.43 + 0.47 * clamp((y + 0.13) / (height + 0.26))
export const cutHeight = (phase: number, height: number) =>
  -0.13 + (height + 0.26) * clamp((phase - 0.43) / 0.47)
