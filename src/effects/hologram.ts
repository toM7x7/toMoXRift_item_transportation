import { clamp, ease, type Timing } from '../transit.ts'
import { panel } from './circuit.ts'
import { transfer } from './transfer.ts'
import type { Visual, VisualContext } from './bloom.ts'

// Both passes travel up in metres. Only the visible half-space changes.
// During a late position update the old body stays completely masked.
export function scanAt(t: number, arrived: boolean, plan: Timing, height: number) {
  const incoming = arrived && t >= plan.rebuild
  const start = incoming ? plan.rebuild : 0.17
  const finish = incoming ? plan.end - 0.22 : plan.jump - 0.09
  const fraction = clamp((t - start) / (finish - start))
  const y = 0.022 + (height * 1.1 + 0.065) * (0.54 * fraction + 0.46 * ease(fraction))
  const side = incoming ? 'reveal' : 'erase'
  // Above the head: erase keeps nothing, reveal keeps everything. A
  // negative sentinel here would erase the completed avatar for five frames.
  const level = fraction >= 1 || (arrived && !incoming) ? 1000 : y
  const opacity = ease((t - start + 0.17) / 0.17) * ease((finish + 0.14 - t) / 0.16)
  return { incoming, fraction, side, level, y, opacity } as const
}
export function hologram(ctx: VisualContext): Visual {
  const { plan, foot, height, pad, origin, end } = ctx
  const disk = panel('scan'),
    wall = panel('column'),
    base = panel('scan')
  const fx = transfer(ctx, 'hologram-stream')
  fx.root.add(base.mesh, disk.mesh, wall.mesh)
  const radius = Math.max(0.54, Math.min(1.22, height * 0.39))
  return {
    frame(t, arrived, first) {
      const s = scanAt(t, arrived, plan, height)
      const center = s.incoming ? end : origin
      const wake = ease(t / 0.17)
      const at = t >= plan.jump
      // Keep a luminous footprint on the source floor. Hand it over to the
      // destination at the jump, even when waiting on a remote position.
      base.mesh.position.copy(at ? end : pad)
      base.mesh.position.y += 0.024
      base.mesh.scale.setScalar(0.705)
      const power = at
        ? ease((t - plan.jump) / 0.1) * ease((plan.end - t) / 0.42)
        : wake * ease((plan.jump - t) / 0.32)
      base.light(t, 1, power * (first ? 0.58 : 0.92), first)
      const f = s.fraction
      const alpha = s.opacity * (first ? 0.55 : 1)
      const r = 0.705 + (radius - 0.705) * wake + 0.055 * Math.sin(f * Math.PI)
      disk.mesh.position.lerpVectors(pad, center, s.incoming ? 1 : wake)
      disk.mesh.position.y = (s.incoming || !arrived ? foot.y : origin.y) + s.y
      disk.mesh.scale.setScalar(r)
      disk.mesh.rotation.y = (s.incoming ? -1 : 1) * f * 0.85
      disk.light(t, 1, alpha, first)
      wall.mesh.position.copy(disk.mesh.position)
      // The luminous rim crosses the same y as the plane, its tail trails behind it.
      const trail = Math.min(height * 0.54, 0.93, Math.max(0.035, s.y))
      wall.mesh.scale.set(r * 0.9, trail, r * 0.9)
      wall.light(t, 1, alpha, first)
      const wash = ease((t - 0.035) / 0.21) * ease((plan.end - 0.025 - t) / 0.19)
      fx.root.visible = true
      fx.skin?.slice(foot, first, s.level, wash < 0.001 ? 'normal' : s.side, wash)
      fx.root.userData.pass = s.incoming ? 'in' : 'out'
      fx.root.userData.height = s.y
    },
    dispose() {
      fx.dispose()
      disk.dispose()
      wall.dispose()
      base.dispose()
    },
  }
}
