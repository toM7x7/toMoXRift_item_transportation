import * as T from 'three'
import { locate, makeSkin, posePoint, surfaceAnchors } from '../avatar.ts'
import { clamp, departure, ease, random, threshold, type Timing } from '../transit.ts'
import type { EffectStyle } from './styles.ts'

export interface VisualContext {
  scene: T.Scene
  id: string
  local: boolean
  first: boolean
  height: number
  allowSkin: boolean
  origin: T.Vector3
  pad: T.Vector3
  end: T.Vector3
  foot: T.Vector3
  handoff: { hidden: boolean }
  plan: Timing
  seed: number
  style: EffectStyle
}
export interface Visual {
  frame(t: number, arrived: boolean, first: boolean, camera: T.Camera): void
  dispose(): void
}
export function bloom(ctx: VisualContext): Visual {
  const { scene, id, local, height, foot, origin, end, style, plan, seed } = ctx
  const heading = end.clone().sub(origin),
    distanceBoost = Math.min(2.8, heading.length() * 0.085)
  const right = new T.Vector3(-heading.z, 0, heading.x)
  if (right.lengthSq() < 0.001) right.set(1, 0, 0)
  right.normalize()
  const count = ctx.first ? style.count.first : style.count.observer,
    rng = random(seed)
  const night = style.motion.turn < 1
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false, vertexColors: true })
  const geo = style.geometry()
  const cloud = new T.InstancedMesh(geo, material, count)
  cloud.frustumCulled = false
  cloud.name = 'petal-stream'
  cloud.userData.surface = false
  cloud.raycast = () => {}
  cloud.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const dummy = new T.Object3D(),
    cam = new T.Vector3(),
    tmp = new T.Vector3(),
    scratch = new T.Vector3()
  const scale = Math.min(1.45, Math.max(0.65, height / 1.6))
  const color = new T.Color()
  const when = (p: T.Vector3) => departure(threshold(p.y, p.x, p.z), height)
  const points = Array.from({ length: count }, (_, i) => {
    const a = rng() * Math.PI * 2,
      b = rng() * Math.PI * 2,
      r = scale * (0.28 + 0.2 * rng()),
      y = rng() * height
    const p = new T.Vector3(r * Math.cos(a), y, r * Math.sin(a)),
      leave = when(p)
    cloud.setColorAt(i, color.setHex(style.palette[i % style.palette.length]))
    return {
      p,
      q: p.clone(),
      a,
      b,
      leave,
      join: plan.end - leave,
      sampledAt: -1,
      size: scale * (0.014 + 0.044 * rng() ** 1.6),
      drift: (rng() - 0.5) * 0.48,
      spin: (rng() < 0.5 ? -1 : 1) * (3 + rng() * 7) * style.motion.turn,
      lane: i % 3,
      spread: rng() ** 2,
    }
  })
  cloud.visible = false
  scene.add(cloud)
  let skin: ReturnType<typeof makeSkin> | undefined
  let target: ReturnType<typeof locate> = null
  let anchors: ReturnType<typeof surfaceAnchors> | undefined
  let cursor = 0,
    atExit = false,
    attempted = false
  function prepare(arrived: boolean, t: number) {
    if (!ctx.allowSkin) return
    if (!attempted) {
      attempted = true
      // The host already updates the scene for rendering. Do not force a second full update.
      target = locate(scene, id, local, foot, height)
      if (target) skin = makeSkin(scene, target, id, height, style.tint, ctx.handoff)
      return
    }
    if (!target) return
    if (!anchors) {
      anchors = surfaceAnchors(target.meshes, count, random(seed))
      if (!anchors.length) {
        skin?.dispose()
        skin = undefined
        target = null
      }
      return
    }
    if (arrived && !atExit) {
      cursor = 0
      atExit = true
    }
    if (cursor >= count || (!arrived && t > 0.43)) return
    // Use at most 70 triangle samples per frame, including after packet delays.
    // Stop at the reconstruction boundary: unmatched points keep their departure pose.
    if (arrived && t >= plan.rebuild) return
    const until = Math.min(count, cursor + 70)
    for (; cursor < until; cursor++) {
      const anchor = anchors[cursor],
        s = points[cursor]
      if (!posePoint(anchor, foot, height, tmp, scratch)) continue
      if (!arrived) {
        s.p.copy(tmp)
        s.leave = when(tmp)
      }
      s.q.copy(tmp)
      s.join = plan.end - when(tmp)
      if (arrived) s.sampledAt = t
      cloud.userData.surface = true
    }
  }
  function frame(t: number, arrived: boolean, first: boolean, camera: T.Camera) {
    const phase = Math.min(t, plan.end - t)
    try {
      prepare(arrived, t)
    } catch {
      target = null
      skin?.dispose()
      skin = undefined
    }
    skin?.update(phase, foot, first)
    cloud.visible = phase > 0.35
    if (!cloud.visible) return
    if (first) camera.getWorldPosition(cam)
    for (let i = 0; i < count; i++) {
      const { p, q, a, b, leave, size, drift, spin, lane, spread, sampledAt } = points[i]
      // Blend the new pose and its binding time together. Replacing one
      // without the other would teleport a whole batch of petals at once.
      const pull =
        sampledAt < 0 ? 0 : ease((t - sampledAt) / Math.min(0.16, Math.max(0.01, points[i].join - sampledAt)))
      const join = (plan.end - leave) * (1 - pull) + points[i].join * pull
      // A few petals unfurl just ahead of the cut, breaking up the outline
      // along the neckline and shoulders before the last sliver vanishes.
      const overlap = i % 4 === 0 ? 0.078 : 0.024
      if (t <= leave - overlap || t >= join + overlap) {
        cloud.instanceMatrix.array.fill(0, i * 16, i * 16 + 16)
        continue
      }
      const f = clamp((t - leave) / (join - leave)),
        u = f + drift * Math.sin(Math.PI * f)
      const edge = Math.min(t - leave, join - t)
      const liftOff = ease((edge + overlap) / 0.082) * (1 - ease(edge / 0.18))
      const arc = Math.sin(Math.PI * u),
        along = ease(u)
      // A common gust carries the petals. Local eddies keep the individual
      // paths distinct without the jitter of drawing new random velocities.
      const twist = u * (night ? 7.8 : 4.4) + lane * 2.094
      const roll = twist + 0.54 * Math.sin(b + 4 * u)
      const fan = (night ? 0.36 : 0.2) + 0.32 * spread
      const lift = (0.34 + distanceBoost + 0.12 * height) * style.motion.rise
      const sway = (fan * Math.cos(roll) + 0.13 * Math.sin(a + 8 * u)) * style.motion.flutter
      const thermal = fan * Math.sin(roll) + 0.13 * Math.cos(a + 9 * u)
      const squeeze = 1 - (night ? 0.78 : 0.62) * arc
      dummy.position.lerpVectors(origin, end, along)
      dummy.position.addScaledVector(p, (1 - along * pull) * squeeze)
      dummy.position.addScaledVector(q, along * pull * squeeze)
      dummy.position.addScaledVector(right, (sway + 0.16 * Math.sin(u * 5)) * arc)
      dummy.position.x += 0.076 * liftOff * Math.cos(a)
      dummy.position.z += 0.076 * liftOff * Math.sin(a)
      dummy.position.y += 0.076 * liftOff * Math.sin(b)
      dummy.position.y += arc * (lift + height * (1 - squeeze) * 0.44 + thermal)
      dummy.position.y = Math.max(dummy.position.y, Math.min(origin.y, end.y) + 0.025)
      dummy.rotation.set(a + spin * u, b + 3.1 * u + 0.7 * Math.sin(a + u * 12), roll + spin * u * 0.62)
      const fade = first ? ease((dummy.position.distanceTo(cam) - 0.4) / 0.48) : 1
      dummy.scale.setScalar(size * fade * ease((edge + overlap) / 0.062))
      dummy.updateMatrix()
      cloud.setMatrixAt(i, dummy.matrix)
    }
    cloud.instanceMatrix.needsUpdate = true
  }
  return {
    frame,
    dispose() {
      skin?.dispose()
      cloud.removeFromParent()
      cloud.dispose()
      geo.dispose()
      material.dispose()
    },
  }
}
