import { distance, type Point, type Side } from './transit.ts'

export const HOLD_MS = 3000
export const PAD_RADIUS = 0.57
const over = (feet: Point, p: Point, r: number) =>
  Math.abs(feet[1] - p[1]) < 0.28 && Math.hypot(feet[0] - p[0], feet[2] - p[2]) <= r
export const onPad = (feet: Point, p: Point) => over(feet, p, PAD_RADIUS)

// This state is per placement and per viewer. No countdown traffic is sent.
export function makeDwell() {
  let side: Side | null = null,
    started = 0,
    last = 0,
    latched = false
  let source: Point = [0, 0, 0],
    dest: Point = [0, 0, 0]
  const meter = { side: null as Side | null, progress: 0 }
  function reset() {
    side = null
    meter.side = null
    meter.progress = 0
  }
  function tick(
    now: number,
    feet: Point,
    a: Point,
    b: Point | null,
    grounded: boolean,
    busy: boolean,
    speed = 0,
  ): Side | null {
    const interrupted = now < last || now - last > 500
    last = now
    // Never release the interlock while jumping, hovering, flying or
    // standing on the arrival pad. Re-arm only outside the rim on the floor.
    if (busy) {
      latched = true
      reset()
      return null
    }
    if (latched) {
      if (grounded && b && !over(feet, a, 0.69) && !over(feet, b, 0.69)) latched = false
      return null
    }
    if (!grounded || speed > 0.22 || !b) {
      reset()
      return null
    }
    const here = onPad(feet, a) ? 'A' : onPad(feet, b) ? 'B' : null
    if (!here) {
      reset()
      return null
    }
    if (here !== side || interrupted || distance(source, a) > 0.035 || distance(dest, b) > 0.035) {
      reset()
      side = here
      started = now
      source = [...a]
      dest = [...b]
    }
    meter.side = here
    meter.progress = Math.min(1, (now - started) / HOLD_MS)
    if (meter.progress < 1) return null
    latched = true
    reset()
    return here
  }
  return { meter, tick, reset }
}
