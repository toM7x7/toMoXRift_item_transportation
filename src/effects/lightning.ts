import * as T from 'three'
import { ease, random } from '../transit.ts'
import { panel } from './circuit.ts'
import { transfer } from './transfer.ts'
import type { Visual, VisualContext } from './bloom.ts'

// Build all the branches once from the synchronized seed. One draw for the
// core, the corona and the short-lived filaments, even across a long span.
function arcs(ctx: VisualContext) {
  const rng = random(ctx.seed),
    { height, origin, end, plan } = ctx
  const pos: number[] = [],
    axis: number[] = [],
    form: number[] = [],
    lifetime: number[] = []
  const vertex = (
    p: T.Vector3,
    dir: T.Vector3,
    w: number,
    side: number,
    s: number,
    t0: number,
    t1: number,
    warm: number,
  ) => {
    pos.push(p.x, p.y, p.z)
    axis.push(dir.x, dir.y, dir.z)
    form.push(side, w, s, warm)
    lifetime.push(t0, t1)
  }
  const jitter = (d: number) => (rng() - 0.5) * d * 2
  const scale = Math.min(1.35, Math.max(0.58, height / 1.72))
  const offset = (base: T.Vector3, x: number, y: number, z: number) =>
    base.clone().add(new T.Vector3(x, y, z))
  function strike(
    a: T.Vector3,
    b: T.Vector3,
    n: number,
    width: number,
    rough: number,
    start: number,
    stop: number,
    warm: number,
  ) {
    const path = [a, b]
    for (let level = 0; level < n; level++) {
      const size = rough * Math.pow(0.62, level)
      for (let i = path.length - 1; i > 0; i--) {
        const m = path[i].clone().lerp(path[i - 1], 0.5)
        path.splice(i, 0, offset(m, jitter(size), jitter(size), jitter(size)))
      }
    }
    const tangent = path.map((p, i) =>
      (path[i + 1] ?? p)
        .clone()
        .sub(path[i - 1] ?? p)
        .normalize(),
    )
    const at = (i: number, side: number) => {
      const u = i / (path.length - 1)
      vertex(path[i], tangent[i], width * scale * (warm > 0.5 ? 1 - 0.86 * u : 1), side, u, start, stop, warm)
    }
    for (let i = 1; i < path.length; i++) {
      at(i - 1, -1)
      at(i, -1)
      at(i, 1)
      at(i - 1, -1)
      at(i, 1)
      at(i - 1, 1)
    }
    return path
  }
  const a = offset(origin, 0, height * 0.56, 0),
    b = offset(end, 0, height * 0.56, 0)
  const span = a.distanceTo(b)
  const bridge = strike(
    a,
    b,
    Math.min(8, Math.max(5, Math.ceil(Math.log2(span / 0.115)))),
    0.138,
    Math.min(1.15, 0.18 + span * 0.105),
    plan.jump - 0.094,
    plan.rebuild + 0.21,
    0,
  )
  for (let i = 0; i < 13; i++) {
    const p = bridge[1 + Math.floor(rng() * (bridge.length - 2))]
    const q = p.clone().lerp(b, 0.04 + rng() * 0.09)
    const tip = offset(q, jitter(0.43), jitter(0.61), jitter(0.5))
    strike(p, tip, 4, 0.061, 0.17, 0.24 + rng() * 0.07, 0.5 + rng() * 0.1, i % 3 ? 1 : 0)
  }
  for (const landing of [false, true]) {
    const foot = landing ? end : origin,
      center = landing ? b : a
    for (let i = 0; i < 12; i++) {
      const angle = i * 2.4,
        radius = (i % 2 ? 0.75 : 0.49) * scale
      const x = Math.cos(angle) * radius,
        z = Math.sin(angle) * radius
      const tip = offset(foot, x, 0.032, z)
      const shoulder = offset(center, x * 0.69, height * (rng() * 0.47 - 0.12), z * 0.69)
      const t0 = landing ? 0.36 + rng() * 0.12 : rng() * 0.16
      const t1 = landing ? 0.68 + rng() * 0.21 : 0.32 + rng() * 0.07
      strike(landing ? shoulder : tip, landing ? tip : shoulder, 4, 0.049, 0.19 * scale, t0, t1, i % 2)
      strike(shoulder, center, 3, 0.038, 0.115 * scale, t0 + 0.018, t1, i % 2)
    }
  }
  // Vertical finishing stroke with forked tips at the destination.
  const hit = strike(offset(end, 0.22, height + 0.84, 0), b, 5, 0.115, 0.235, 0.333, 0.691, 0)
  for (let i = 0; i < 5; i++)
    strike(hit[i * 5 + 3], offset(b, jitter(0.68), jitter(0.43), jitter(0.47)), 4, 0.046, 0.14, 0.35, 0.63, 1)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('aAxis', new T.Float32BufferAttribute(axis, 3))
  g.setAttribute('aForm', new T.Float32BufferAttribute(form, 4))
  g.setAttribute('aTime', new T.Float32BufferAttribute(lifetime, 2))
  const uTime = { value: 0 },
    uFirst = { value: 0 }
  const mat = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uTime, uFirst },
    vertexShader: `
    attribute vec4 aForm;
    attribute vec3 aAxis;
    attribute vec2 aTime;
    uniform float uTime;
    varying vec4 arcData;
    void main(){
     float s=aForm.z;
     float u=(uTime-aTime.x)/(aTime.y-aTime.x);
     float light=smoothstep(.17*s,.17*s+.08,u)*(1.-smoothstep(.42+.17*s,1.,u));
     vec3 p=position+.017*sin(95.*uTime+s*36.)*sin(3.14159*s)*vec3(.45,1.,.65);
     vec4 view=modelViewMatrix*vec4(p,1.);
     vec2 tangent=(modelViewMatrix*vec4(aAxis,0.)).xy;
     vec2 across=normalize(vec2(-tangent.y,tangent.x)+vec2(.00001));
     view.xy+=across*aForm.x*aForm.y*(.45+.55*light);
     arcData=vec4(aForm.x,light,aForm.w,length(view.xyz));
     gl_Position=projectionMatrix*view;
    }`,
    fragmentShader: `
    varying vec4 arcData;
    uniform float uFirst;
    void main(){
     float d=abs(arcData.x);
     float white=1.-smoothstep(.033,.125,d);
     float halo=exp(-4.1*d);
     vec3 glow=mix(vec3(.13,.15,1.),vec3(1.,.35,.026),arcData.z);
     vec3 col=mix(glow,vec3(.88,.98,1.),white);
     float safe=mix(1.,.76*smoothstep(.44,.98,arcData.w),uFirst);
     gl_FragColor=vec4(col,(white+halo*.87)*arcData.y*safe);
     #include <colorspace_fragment>
    }`,
  })
  mat.forceSinglePass = true
  const mesh = new T.Mesh(g, mat)
  mesh.name = 'transit-bolts'
  mesh.raycast = () => {}
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  return {
    mesh,
    update(t: number, first: boolean) {
      uTime.value = t
      uFirst.value = first ? 1 : 0
    },
    dispose() {
      mesh.removeFromParent()
      g.dispose()
      mat.dispose()
    },
  }
}
export function lightning(ctx: VisualContext): Visual {
  const lines = arcs(ctx),
    shock = panel('scan', true)
  const fx = transfer(ctx, 'lightning-stream')
  fx.root.add(lines.mesh, shock.mesh)
  return {
    frame(t, arrived, first) {
      const { plan, origin, end, foot } = ctx
      lines.update(t, first)
      const u = t < plan.jump ? t / plan.jump : (t - plan.jump) / (plan.end - plan.jump)
      shock.mesh.position.copy(t < plan.jump ? origin : end)
      shock.mesh.position.y += 0.037
      shock.mesh.scale.setScalar(0.42 + ease(u) * 0.76)
      shock.mesh.rotation.y = t * 3
      shock.light(t, 1, ease(u / 0.2) * ease((1 - u) / 0.76) * (first ? 0.52 : 1), first)
      const hidden = t > plan.jump - 0.048 && (!arrived || t < plan.rebuild + 0.015)
      fx.skin?.slice(foot, first, hidden ? 1000 : -1000, t < 0.13 || t > 0.59 ? 'normal' : 'charge')
    },
    dispose() {
      fx.dispose()
      lines.dispose()
      shock.dispose()
    },
  }
}
