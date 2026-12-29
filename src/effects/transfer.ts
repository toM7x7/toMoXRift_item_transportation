import * as T from 'three'
import { locate, makeSkin } from '../avatar.ts'
import type { VisualContext } from './bloom.ts'

// Only acquire a unique avatar. Rings and bolts are independent of this
// optional step so a missing rig cannot interfere with a teleport.
export function transfer(ctx: VisualContext, name: string) {
  const root = new T.Group()
  root.name = name
  // Dwell can create a flight after the update loop. Keep the first draw
  // from showing unpositioned geometry at the origin (including in mirrors).
  root.visible = false
  let skin: ReturnType<typeof makeSkin> | undefined
  try {
    const target = ctx.allowSkin && locate(ctx.scene, ctx.id, ctx.local, ctx.foot, ctx.height)
    if (target) skin = makeSkin(ctx.scene, target, ctx.id, ctx.height, ctx.style.tint, ctx.handoff)
  } catch {
    /* unidentified or unsupported rig */
  }
  root.userData.surface = !!skin
  ctx.scene.add(root)
  return {
    root,
    skin,
    dispose() {
      skin?.dispose()
      root.removeFromParent()
    },
  }
}
