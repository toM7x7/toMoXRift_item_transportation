import * as T from 'three'
import { distance, init, step, timing, type Point, type Ticket } from './transit.ts'
import { bloom, type Visual, type VisualContext } from './effects/bloom.ts'
import { styles } from './effects/styles.ts'
import { hologram } from './effects/hologram.ts'
import { lightning } from './effects/lightning.ts'
import { shadow } from './effects/shadow.ts'
export type Flight = ReturnType<typeof createFlight>
export type Actor = { id: string; local: boolean; feet: Point; height: number; first: boolean }
const vector = (p: Point) => new T.Vector3(...p)
const busy = new WeakMap<T.Scene, Set<string>>()
export function isBusy(scene: T.Scene, id: string) {
  return !!busy.get(scene)?.has(id)
}
export function createFlight(
  scene: T.Scene,
  actor: Actor,
  from: Point,
  to: Point,
  msg: Ticket,
  age: number,
  allowSkin = true,
  createVisual: (context: VisualContext) => Visual = msg.style === 'hologram'
    ? hologram
    : msg.style === 'lightning'
      ? lightning
      : msg.style === 'shadow'
        ? shadow
        : bloom,
) {
  const { id, height, local } = actor
  const plan = timing(distance(from, to), msg.style),
    state = init(),
    start = performance.now() - age
  const foot = vector(actor.feet),
    origin = age >= (plan.jump - 0.08) * 1000 && distance(actor.feet, to) < 1 ? vector(from) : foot.clone()

  const end = vector(to)
  const handoff = { hidden: false }
  let visual: Visual | undefined
  try {
    if (msg.style !== 'off')
      visual = createVisual({
        scene,
        id,
        height,
        local,
        origin,
        pad: vector(from),
        end,
        foot,
        handoff,
        allowSkin,
        plan,
        seed: msg.seed,
        style: styles[msg.style ?? 'sakura'],
        first: actor.first,
      })
  } catch {
    console.warn('[花移り] 演出を準備できないため移動のみ実行します')
  }
  if (!busy.has(scene)) busy.set(scene, new Set())
  busy.get(scene)!.add(id)
  function frame(now: number, feet: Point, first: boolean, camera: T.Camera) {
    const elapsed = (now - start) / 1000
    foot.fromArray(feet)
    const atSource = foot.distanceTo(origin) < 0.57
    const action = step(state, elapsed, plan, local, atSource, distance(feet, to) < 0.85)
    if (action === 'stop' || action === 'cancel') return action
    const t = elapsed - state.lag
    // The renderer can interpolate the rig independently of getMovement().
    // Cover both an early position packet and a late arrival, even when the
    // effect clock is held exactly at rebuild while waiting for the packet.
    handoff.hidden = (t >= plan.jump || !atSource) && (!state.arrived || t < plan.rebuild)
    if (!state.sent && local && t < 0.43) origin.copy(foot)
    if (state.arrived) end.copy(foot)
    try {
      visual?.frame(t, state.arrived, first, camera)
    } catch {
      visual?.dispose()
      visual = undefined
    }
    return action
  }
  return {
    msg,
    from,
    to,
    local,
    frame,
    dispose() {
      busy.get(scene)?.delete(id)
      visual?.dispose()
    },
  }
}
