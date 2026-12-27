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
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false })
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
      size: scale * (0.023 + rng() * 0.044),
      drift: (rng() - 0.5) * 0.42,
      spin: (6 + rng() * 10) * style.motion.turn,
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
    cloud.visible = phase > 0.4
    if (!cloud.visible) return
    if (first) camera.getWorldPosition(cam)
    for (let i = 0; i < count; i++) {
      const { p, q, a, b, leave, join, size, drift, spin } = points[i]
      if (t <= leave || t >= join) {
        cloud.instanceMatrix.array.fill(0, i * 16, i * 16 + 16)
        continue
      }
      const f = clamp((t - leave) / (join - leave)),
        u = f + drift * Math.sin(Math.PI * f)
      const arc = Math.sin(Math.PI * u),
        along = ease(u)
      const flutter = (0.34 * Math.sin(a + 7 * u) + 0.17 * Math.sin(b + 13 * u)) * arc * style.motion.flutter
      const lift =
        arc *
        (0.54 + distanceBoost + 0.39 * Math.cos(b + 6 * u) + 0.17 * Math.sin(a + 12 * u)) *
        style.motion.rise
      dummy.position.lerpVectors(origin, end, along)
      dummy.position.addScaledVector(p, (1 - along) * (1 - 0.63 * arc))
      dummy.position.addScaledVector(q, along * (1 - 0.63 * arc))
      dummy.position.addScaledVector(right, flutter)
      dummy.position.y += lift + height * 0.35 * arc
      dummy.position.x += arc * 0.18 * Math.cos(a + 6 * u)
      dummy.position.z += arc * 0.18 * Math.sin(a + 6 * u)
      dummy.rotation.set(a + spin * u, b + u * 10, a + u * 8)
      const fade = first ? ease((dummy.position.distanceTo(cam) - 0.4) / 0.48) : 1
      dummy.scale.setScalar(size * fade * ease(Math.min(t - leave, join - t) / 0.05))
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
