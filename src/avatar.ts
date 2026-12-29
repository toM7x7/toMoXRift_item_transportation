import {
  Color,
  MeshStandardMaterial,
  MeshBasicMaterial,
  Vector3,
  type Mesh,
  type SkinnedMesh,
  type Object3D,
  type Scene,
  type Material,
  type Bone,
} from 'three'
import { cutHeight } from './transit.ts'

const within = (obj: Object3D, root: Object3D) => {
  for (let n: Object3D | null = obj; n; n = n.parent) if (n === root) return true
  return false
}
const match = (name: string, role: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .endsWith(role)
type Target = { meshes: Mesh[]; hips: Bone; scope: Object3D; marker: Object3D | null }
// This convention is not part of the SDK. Reject ambiguity instead of choosing
// the closest skeleton. Never include props, other actors or the entire scene.
export function locate(
  scene: Scene,
  id: string,
  local: boolean,
  feet: Vector3,
  height: number,
): Target | null {
  const markers: Object3D[] = [],
    skins: SkinnedMesh[] = []
  scene.traverseVisible((o) => {
    if (
      o.parent &&
      o.parent !== scene &&
      typeof o.userData?.id === 'string' &&
      o.userData.id.startsWith('remote-player-') &&
      typeof o.userData.onInteract === 'function'
    )
      markers.push(o)
    if ((o as SkinnedMesh).isSkinnedMesh) skins.push(o as SkinnedMesh)
  })
  const targets = markers.filter((m) => m.userData.id === 'remote-player-' + id)
  if (!local && targets.length !== 1) return null
  const marker = local ? null : targets[0],
    scope = marker?.parent ?? scene
  if (marker && markers.some((m) => m !== marker && within(m, scope))) return null
  const candidates = skins.filter(
    (m) => within(m, scope) && !markers.some((n) => n !== marker && within(m, n.parent!)),
  )
  const valid = new Set<Bone>()
  for (const m of candidates) {
    const bones = m.skeleton?.bones
    if (!bones?.some((b) => match(b.name, 'head'))) continue
    for (const b of bones) {
      if (!match(b.name, 'hips') && !match(b.name, 'pelvis')) continue
      const p = b.getWorldPosition(new Vector3()).sub(feet)
      // Some stylized rigs put the pelvis at floor level. Require a head
      // within this chain before accepting their unusually low hips.
      if (!bones.some((head) => match(head.name, 'head') && within(head, b))) continue
      if (Math.hypot(p.x, p.z) < Math.max(0.42, 0.28 * height) && p.y > -0.06 && p.y < height * 0.9)
        valid.add(b)
    }
  }
  if (valid.size !== 1) return null
  const hips = Array.from(valid)[0]
  const meshes: Mesh[] = candidates.filter((m) => m.skeleton?.bones.some((b) => within(b, hips)))
  // Rigid hair / accessories may be attached directly to a bone.
  hips.traverseVisible((o) => {
    const part = o as Mesh
    if (!part.isMesh || (part as SkinnedMesh).isSkinnedMesh || !within(part, scope)) return
    for (let n: Object3D | null = part; n && n !== hips; n = n.parent) {
      if (typeof n.userData?.onInteract === 'function' || 'isInstancedMesh' in n) return
    }
    meshes.push(part)
  })
  if (!meshes.length || meshes.length > 80 || meshes.some((m) => !m.geometry.attributes.position)) return null
  return { meshes, hips, scope, marker }
}

type Swap = { mesh: Mesh; before: Mesh['material']; after: Mesh['material'] }
type Effect = { before(): void; restore(): void }
type Manager = { effects: Set<Effect>; dispose(): void }
const managers = new WeakMap<Scene, Manager>()
// One transaction covers a primary camera and its nested mirror renders.
// Restore even if the renderer throws and onAfterRender is skipped.
function register(scene: Scene, effect: Effect) {
  let mgr = managers.get(scene)
  if (!mgr) {
    const effects = new Set<Effect>(),
      enter = scene.onBeforeRender,
      exit = scene.onAfterRender
    let depth = 0
    const unwind = () => {
      depth = 0
      for (const fx of effects) fx.restore()
    }
    const before: Scene['onBeforeRender'] = function (this: Scene, ...args) {
      enter.call(this, ...args)
      if (depth++ === 0) {
        queueMicrotask(() => {
          if (depth) unwind()
        })
        for (const fx of effects) fx.before()
      }
    }
    const after: Scene['onAfterRender'] = function (this: Scene, ...args) {
      if (--depth <= 0) unwind()
      exit.call(this, ...args)
    }
    scene.onBeforeRender = before
    scene.onAfterRender = after
    mgr = {
      effects,
      dispose() {
        if (scene.onBeforeRender === before) scene.onBeforeRender = enter
        if (scene.onAfterRender === after) scene.onAfterRender = exit
        managers.delete(scene)
      },
    }
    managers.set(scene, mgr)
  }
  mgr.effects.add(effect)
  return () => {
    effect.restore()
    mgr.effects.delete(effect)
    if (!mgr.effects.size) mgr.dispose()
  }
}

const owned = new WeakSet<Material>()
export function makeSkin(
  scene: Scene,
  target: Target,
  id: string,
  height: number,
  color = 0xff87b2,
  handoff = { hidden: false },
) {
  const cut = { value: 0 },
    blend = { value: 1 },
    mode = { value: 0 },
    sink = { value: 0 },
    origin = { value: new Vector3() },
    near = { value: 0 }
  const variants = new Map<Material, MeshBasicMaterial | MeshStandardMaterial>(),
    saved: Swap[] = []
  // Swap just the captured mesh materials. Hiding the parent would also
  // suppress unrelated children such as held objects and interaction targets.
  const hidden = new MeshBasicMaterial({ visible: false })
  owned.add(hidden)
  const scratch = new Vector3()
  function variant(m: Material) {
    if (owned.has(m)) throw Error('Already transforming')
    let v = variants.get(m)
    if (v) return v
    const base = m as MeshBasicMaterial
    // Retain the shaded base through the wash. An unlit copy of a lit
    // texture produces a single-frame flash before the first tint appears.
    const options = {
      color: base.color ?? 0xffffff,
      vertexColors: !!base.vertexColors,
      side: m.side,
      transparent: m.transparent,
      opacity: m.opacity,
      depthWrite: m.depthWrite,
      depthTest: m.depthTest,
      map: base.map ?? null,
      alphaMap: base.alphaMap ?? null,
      visible: m.visible && m.colorWrite && m.opacity > 0.01,
      alphaTest: m.transparent ? m.alphaTest : Math.max(0.1, m.alphaTest),
      fog: base.fog !== false,
      toneMapped: m.toneMapped,
    } as const
    v =
      m instanceof MeshStandardMaterial
        ? new MeshStandardMaterial({
            ...options,
            roughness: m.roughness,
            metalness: m.metalness,
            emissive: m.emissive,
            emissiveIntensity: m.emissiveIntensity,
            emissiveMap: m.emissiveMap,
            normalMap: m.normalMap,
            normalScale: m.normalScale,
            roughnessMap: m.roughnessMap,
            metalnessMap: m.metalnessMap,
          })
        : new MeshBasicMaterial(options)
    v.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        flowerCut: cut,
        flowerBlend: blend,
        flowerTint: { value: new Color(color) },
        flowerFoot: origin,
        flowerNear: near,
        transferMode: mode,
        shadowDepth: sink,
      })
      s.vertexShader =
        'uniform float shadowDepth; varying vec3 flowerPoint,flowerNormal; varying float flowerDepth;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
            // MeshBasicMaterial already skins the normals. Reuse them so
            // the rim follows the rig smoothly on low-poly avatars.
            #if defined(USE_SKINNING) || defined(USE_ENVMAP) || defined(STANDARD)
              flowerNormal=transformedNormal*mat3(viewMatrix);
            #else
              flowerNormal=(normalMatrix*normal)*mat3(viewMatrix);
            #endif
            flowerPoint=(modelMatrix*vec4(transformed,1.)).xyz;
            // Move the skinned vertices in world metres, after animation. Leave
            // the rig, physics capsule and the viewer's camera where they are.
            if(shadowDepth>0.){
              flowerPoint.y-=shadowDepth;
              mvPosition=viewMatrix*vec4(flowerPoint,1.);
              gl_Position=projectionMatrix*mvPosition;
            }
            flowerDepth=-mvPosition.z;`,
        )
      s.fragmentShader =
        'uniform float flowerBlend,flowerCut,flowerNear,transferMode; uniform vec3 flowerFoot,flowerTint; varying vec3 flowerPoint,flowerNormal; varying float flowerDepth;\n' +
        s.fragmentShader.replace(
          '#include <fog_fragment>',
          `#include <fog_fragment>
          {
            vec3 p=flowerPoint-flowerFoot;
            vec3 washColor;
            vec3 flatN=cross(dFdx(flowerPoint),dFdy(flowerPoint));
            vec3 n=dot(flowerNormal,flowerNormal)>.00001 ? normalize(flowerNormal) : normalize(flatN);
            if(dot(n,flatN)<0.)n=-n;
            float rim=pow(1.-clamp(abs(dot(n,normalize(cameraPosition-flowerPoint))),0.,1.),2.);
            float facet=clamp(.45+.55*dot(n,normalize(vec3(-.4,.8,.6))),0.,1.);
            float lineWidth=fwidth(p.y)*258.;
            if(flowerDepth<flowerNear)discard;
            if(transferMode==0.){
              float h=p.y+.07*sin(13.*p.x+7.*p.z)+.022*sin(47.*p.x-27.*p.z);
              float edge=h-flowerCut;
              if(edge<0.)discard;
              vec3 silk=flowerTint*(.45+.72*pow(facet,1.6))+vec3(.48,.39,.38)*rim;
              float halo=exp(-edge*21.);
              washColor=mix(silk,vec3(1.,.91,.81),.84*halo)+flowerTint*halo*.6;
            }else{
              float gap=(p.y-flowerCut)*sign(transferMode);
              if(gap<0.)discard;
              if(transferMode==3.){
                float edge=exp(-gap*21.);
                vec3 ink=vec3(.001,.0006,.003)+vec3(.013,.006,.027)*facet*facet;
                float back=pow(max(0.,dot(n,normalize(vec3(-.8,.45,-.36)))),2.);
                washColor=ink+vec3(.4,.18,.8)*(rim*.97+edge*.82+back*.32);
              }else if(transferMode==2.){
                vec3 plasma=mix(vec3(.055,.022,.27),vec3(.55,.32,.99),facet*facet);
                washColor=mix(plasma,vec3(1.,.92,.64),smoothstep(.19,.78,rim+.26*facet));
              }else{
                float stripes=.5+.5*cos(p.y*258.)*(1.-smoothstep(1.6,5.,lineWidth));
                float pulse=exp(-gap*14.);
                vec3 body=mix(vec3(.001,.02,.085),vec3(.018,.44,.92),.14+.66*facet*facet+.20*stripes);
                body+=vec3(.01,.42,.56)*pulse;
                washColor=mix(body,vec3(.71,.99,1.),clamp(.84*rim+exp(-gap*44.),0.,1.));
              }
            }
            gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(washColor,1.)).rgb,flowerBlend);
          }`,
        )
    }
    owned.add(v)
    variants.set(m, v)
    return v
  }
  let active = false,
    failed = false
  const restore = () => {
    for (const { mesh, before, after } of saved) if (mesh.material === after) mesh.material = before
    saved.length = 0
  }
  const { marker, scope, hips, meshes } = target
  const unregister = register(scene, {
    restore,
    before() {
      if (failed || (!active && !handoff.hidden)) return
      try {
        if (
          !within(scope, scene) ||
          !within(hips, scene) ||
          (marker && (marker.parent !== scope || marker.userData.id !== 'remote-player-' + id))
        ) {
          failed = true
          return
        }
        const p = hips.getWorldPosition(scratch).sub(origin.value)
        const displaced = Math.hypot(p.x, p.z) > 0.85 || Math.abs(p.y) > height + 0.3
        // A remote rig can still be between pads after the arrival packet.
        // Its original marker must still match. Outside the handoff, keep
        // the distance guard for a local rig without a remote marker.
        if (displaced && !marker && !handoff.hidden) return
        const conceal = handoff.hidden || displaced
        for (const mesh of meshes) {
          if (!within(mesh, scope)) {
            failed = true
            restore()
            return
          }
          const before = mesh.material
          const after = conceal ? hidden : Array.isArray(before) ? before.map(variant) : variant(before)
          saved.push({ mesh, before, after })
          mesh.material = after
        }
      } catch {
        restore()
        failed = true
      }
    },
  })
  return {
    update(phase: number, foot: Vector3, first: boolean) {
      sink.value = 0
      mode.value = 0
      active = phase > 0.16
      blend.value = Math.min(1, Math.max(0, (phase - 0.16) / 0.22))
      origin.value.copy(foot)
      cut.value = phase >= 0.9 ? 1000 : phase < 0.43 ? -1000 : cutHeight(phase, height)
      near.value = first ? 0.27 : 0
    },
    slice(
      floor: Vector3,
      first: boolean,
      level: number,
      kind: 'erase' | 'reveal' | 'charge' | 'normal',
      strength = 1,
    ) {
      blend.value = strength
      sink.value = 0
      active = kind !== 'normal'
      origin.value.copy(floor)
      near.value = first ? 0.35 : 0
      mode.value = kind === 'reveal' ? -1 : kind === 'charge' ? 2 : 1
      cut.value = level
    },
    submerge(floor: Vector3, first: boolean, depth: number, enabled: boolean, strength = 1) {
      blend.value = strength
      origin.value.copy(floor)
      near.value = first ? 0.38 : 0
      mode.value = 3
      sink.value = depth
      cut.value = 0.026
      active = enabled
    },
    dispose() {
      unregister()
      hidden.dispose()
      for (const v of variants.values()) v.dispose()
      variants.clear()
    },
  }
}

// Pick triangle references in bind space, without CPU-skinning 4x as many
// candidates. Only the selected points need a current pose. The same triangle
// and barycentric weights are evaluated again after arrival.
export function surfaceAnchors(meshes: Mesh[], n: number, rng: () => number) {
  let total = 0
  const spans = meshes.map((m) => {
    const g = m.geometry,
      begin = total
    total += Math.floor((g.index?.count ?? g.attributes.position.count) / 3)
    return { m, begin, end: total }
  })
  if (!total) return []
  const candidates: { mesh: Mesh; indices: [number, number, number]; area: number }[] = []
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  let span = 0,
    area = 0
  for (let i = 0; i < n * 3; i++) {
    const j = Math.floor(((i + rng()) * total) / (n * 3))
    while (spans[span].end <= j) span++
    const { m, begin } = spans[span],
      g = m.geometry,
      first = (j - begin) * 3
    const x = g.index?.getX(first) ?? first,
      y = g.index?.getX(first + 1) ?? first + 1,
      z = g.index?.getX(first + 2) ?? first + 2
    const pos = g.attributes.position
    a.fromBufferAttribute(pos, x).applyMatrix4(m.matrixWorld)
    b.fromBufferAttribute(pos, y).applyMatrix4(m.matrixWorld).sub(a)
    c.fromBufferAttribute(pos, z).applyMatrix4(m.matrixWorld).sub(a)
    const size = b.cross(c).length()
    if (!Number.isFinite(size) || size < 1e-10) continue
    area += size
    candidates.push({ mesh: m, indices: [x, y, z], area })
  }
  if (!area) return []
  let cursor = 0
  return Array.from({ length: n }, (_, i) => {
    const w = ((i + rng()) * area) / n
    while (cursor < candidates.length - 1 && candidates[cursor].area < w) cursor++
    const { mesh, indices } = candidates[cursor]
    const u = Math.sqrt(rng()),
      v = rng()
    return { mesh, indices, u: u * (1 - v), v: u * v }
  })
}
export function posePoint(
  anchor: ReturnType<typeof surfaceAnchors>[number],
  foot: Vector3,
  height: number,
  out: Vector3,
  tmp: Vector3,
) {
  const {
    mesh,
    indices: [x, y, z],
    u,
    v,
  } = anchor
  mesh.getVertexPosition(x, out).multiplyScalar(1 - u - v)
  out.addScaledVector(mesh.getVertexPosition(y, tmp), u).addScaledVector(mesh.getVertexPosition(z, tmp), v)
  out.applyMatrix4(mesh.matrixWorld).sub(foot)
  return out.lengthSq() < (height * 1.6) ** 2
}
export function sampleSurface(meshes: Mesh[], foot: Vector3, height: number, n: number, rng: () => number) {
  const tmp = new Vector3()
  return surfaceAnchors(meshes, n, rng).flatMap((a) => {
    const p = new Vector3()
    return posePoint(a, foot, height, p, tmp) ? [p] : []
  })
}
