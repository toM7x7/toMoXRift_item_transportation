import * as T from 'three'
import { ease, random } from '../transit.ts'
import { panel } from './circuit.ts'
import { transfer } from './transfer.ts'
import type { Visual, VisualContext } from './bloom.ts'

// A leader traces the channel, then a single luminous wave runs back from
// ground contact. Keep the same seeded geometry throughout, including both
// eyes of an XR view. Each segment is an indexed quad in one transparent draw.
function arcs(ctx: VisualContext) {
  const rng = random(ctx.seed)
  const { height, origin, end, plan } = ctx
  const scale = Math.min(1.35, Math.max(0.58, height / 1.72))
  const pos: number[] = [],
    axis: number[] = [],
    form: number[] = [],
    times: number[] = [],
    index: number[] = []
  const jitter = (r: number) => (2 * rng() - 1) * r
  const offset = (p: T.Vector3, x: number, y: number, z: number) => new T.Vector3(p.x + x, p.y + y, p.z + z)
  function segment(
    a: T.Vector3,
    b: T.Vector3,
    radius: number,
    energy: number,
    leader: number,
    strike: number,
    fade: number,
    warmth: number,
  ) {
    const first = pos.length / 3
    for (let i = 0; i < 4; i++) {
      const p = i < 2 ? a : b
      pos.push(p.x, p.y, p.z)
      axis.push(b.x - a.x, b.y - a.y, b.z - a.z)
      form.push(i < 2 ? -1 : 1, i % 2 ? 1 : -1, radius * scale, energy)
      times.push(leader, strike, fade, warmth)
    }
    index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
  }
  // Uneven steps with decreasing displacement at each octave. Leave the
  // attachment points exact so that every fork genuinely meets its parent.
  function channel(a: T.Vector3, b: T.Vector3, levels: number, rough: number, floor?: number) {
    const points = [a]
    function split(p: T.Vector3, q: T.Vector3, n: number, r: number) {
      if (!n) {
        points.push(q)
        return
      }
      const m = p.clone().lerp(q, 0.5 + jitter(0.11))
      m.x += jitter(r)
      m.z += jitter(r)
      // Ground currents stay planar. Slanted channels must also wander
      // vertically, otherwise their forks look like angular wire cages.
      if (floor === undefined || p.y > floor || q.y > floor) m.y += jitter(r)
      if (floor !== undefined) m.y = Math.max(m.y, floor)
      split(p, m, n - 1, r * 0.53)
      split(m, q, n - 1, r * 0.53)
    }
    split(a, b, levels, rough)
    return points
  }
  // Timing is continuous along a path. A negative duration here propagates
  // the return stroke in the opposite direction to its preceding leader.
  function line(
    path: T.Vector3[],
    width: number,
    power: number,
    leader: number,
    travel: number,
    peak: number,
    wave: number,
    decay: number,
    warmth = 0,
    taper = 0,
  ) {
    for (let i = 1; i < path.length; i++) {
      const u = (i - 0.5) / (path.length - 1)
      const strength = 1 - u * taper
      const hit = peak + wave * u
      segment(
        path[i - 1],
        path[i],
        width * (0.29 + 0.71 * strength),
        power * strength,
        leader + travel * u,
        hit,
        hit + decay,
        warmth,
      )
    }
  }

  const a = offset(origin, 0, height * 0.58, 0)
  const b = offset(end, 0, height * 0.87, 0)
  const span = a.distanceTo(b)
  const direction = b.clone().sub(a).normalize()
  const bridge = channel(
    a,
    b,
    Math.min(8, Math.max(6, Math.ceil(Math.log2(span / 0.067)))),
    Math.min(1.4, 0.102 * span),
  )
  const bow = Math.min(0.45 * scale, span * 0.094)
  bridge.forEach((p, i) => {
    const u = i / (bridge.length - 1)
    // Retain the broad arc while breaking long straight stretches on the
    // arms of the bridge. The end points stay pinned to the two electrodes.
    if (i > 0 && i < bridge.length - 1) {
      const kink = jitter(0.022 * scale) + Math.sin(u * 34.5 + (ctx.seed % 17)) * bow * 0.09
      p.y = Math.max(p.y + Math.sin(Math.PI * u) * bow + kink, Math.min(origin.y, end.y) + 0.12)
    }
  })
  const contact = plan.rebuild - 0.033
  // The travelling leader is visible from A before the body disappears.
  // Keep B conductive through the start of reconstruction, then cool it.
  line(bridge, 0.01, 1, 0.147, 0.158, plan.jump - 0.058, 0.113, 0.258)
  for (let i = 0; i < 11; i++) {
    const u = (i + 0.42 + jitter(0.32)) / 11
    const p = bridge[Math.round(u * (bridge.length - 1))]
    const size = scale * (i % 3 === 0 ? 0.91 : 0.46) * (1 + jitter(0.31))
    const rise = i % 2 && p.y < Math.max(a.y, b.y) + 0.26 * scale
    const tip = offset(
      p,
      jitter(0.46 * size),
      (rise ? 0.57 : -0.69) * size,
      jitter(0.63 * size),
    ).addScaledVector(direction, size * (0.5 + jitter(0.34)))
    tip.y = Math.max(tip.y, Math.min(origin.y, end.y) + 0.16)
    const fork = channel(p, tip, 4, size * 0.175)
    const start = 0.155 + 0.158 * u
    const hit = plan.jump - 0.06 + 0.113 * u
    line(fork, 0.0053, 0.79, start, 0.054, hit, 0.031, 0.18, 0.095, 0.89)
    if (i % 2 === 0) {
      const branch = offset(tip, jitter(0.36 * size), jitter(0.47 * size), jitter(0.36 * size))
      line(
        channel(fork[7], branch, 3, size * 0.08),
        0.0028,
        0.49,
        start + 0.024,
        0.041,
        hit + 0.02,
        0.03,
        0.116,
        0,
        1,
      )
    }
  }

  for (const incoming of [false, true]) {
    const base = incoming ? end : origin
    const ground = offset(base, 0, 0.046, 0)
    const hub = incoming ? b : a
    const floor = ground.y
    const spine = channel(hub, ground, 5, 0.16 * scale, floor)
    if (incoming) line(spine, 0.013, 1.04, 0.29, 0.09, contact + 0.063, -0.063, 0.258)
    // Let the last remnant at the chest decay with the start of the bridge
    // (both end at 0.52 s). Otherwise its tip hangs in midair after transfer.
    else line(spine, 0.009, 0.92, 0.014, 0.043, 0.21, -0.067, 0.31)
    // A small soft pool and a contact point share the lightning draw. The
    // negative energy flags a floor-aligned quad instead of another channel.
    const peak = incoming ? contact : 0.12
    segment(ground, ground, 1.12, -0.91, peak - 0.088, peak, peak + (incoming ? 0.434 : 0.32), 0.17)
    for (let i = 0; i < 7; i++) {
      const azimuth = i * 2.4 + jitter(0.34)
      const x = Math.cos(azimuth) * scale,
        z = Math.sin(azimuth) * scale
      const radius = 0.5 + jitter(0.195)
      const root = spine[2 + Math.floor(rng() * 16)]
      const foot = offset(ground, x * radius, 0, z * radius)
      const bend = offset(
        root,
        x * (radius + 0.04),
        -(root.y - floor) * (0.3 + jitter(0.14)),
        z * (radius + 0.04),
      )
      bend.y = Math.max(bend.y, floor + 0.11 * scale)
      const fork = channel(root, bend, 3, 0.1 * scale, floor)
      fork.push(...channel(bend, foot, 4, 0.124 * scale, floor).slice(1))
      const warmth = i % 3 === 0 ? 0.88 : 0.06
      if (incoming) {
        line(fork, 0.0049, 0.62, 0.324 + rng() * 0.056, 0.084, peak + 0.042, 0.067, 0.206, warmth, 0.71)
      } else {
        line(
          fork.reverse(),
          0.005,
          0.65,
          rng() * 0.098,
          0.091,
          0.119 + rng() * 0.051,
          0.072,
          0.175,
          warmth,
          0.56,
        )
      }
      const path = channel(
        ground,
        offset(ground, x * (radius + 0.47), 0, z * (radius + 0.47)),
        4,
        0.089 * scale,
        floor,
      )
      line(path, 0.0078, 0.95, peak - 0.08, 0.058, peak, 0.078, incoming ? 0.328 : 0.193, 0.89, 0.76)
    }
  }

  const g = new T.BufferGeometry()
  g.setIndex(index)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('aAxis', new T.Float32BufferAttribute(axis, 3))
  g.setAttribute('aForm', new T.Float32BufferAttribute(form, 4))
  g.setAttribute('aTime', new T.Float32BufferAttribute(times, 4))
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
    attribute vec4 aForm,aTime;
    attribute vec3 aAxis;
    uniform float uTime;
    varying vec4 vStroke, vLight;
    void main(){
      vec4 eye = modelViewMatrix * vec4(position, 1.);
      float radius = aForm.z;
      float leader = smoothstep(aTime.x, aTime.x + .036, uTime);
      float surge = smoothstep(aTime.y - .042, aTime.y + .016, uTime);
      float tail = 1. - smoothstep(aTime.y + .021, aTime.z, uTime);
      float energy = (.33 * leader * (1. - surge) + surge) * tail;
      vLight = vec4(energy * abs(aForm.w), aTime.w, length(eye.xyz), surge * tail);
      if (aForm.w < 0.) {
        eye.xyz += mat3(modelViewMatrix) * vec3(aForm.x * radius, 0., aForm.y * radius);
        vStroke = vec4(aForm.xy, -1., 0.);
      } else {
        vec3 axis = mat3(modelViewMatrix) * aAxis;
        vec2 projected = axis.xy - eye.xy * (axis.z / min(-.01, eye.z));
        float len = length(projected);
        vec2 dir = projected / max(len, .00001);
        float extent = radius * 9. + .008;
        float cap = extent * .55;
        eye.xy += cap * aForm.x * dir + extent * aForm.y * vec2(-dir.y, dir.x);
        vStroke = vec4(aForm.y * extent, mix(-cap, len + cap, step(0., aForm.x)), len, radius);
      }
      gl_Position = projectionMatrix * eye;
    }`,
    fragmentShader: `
    varying vec4 vStroke, vLight;
    uniform float uFirst;
    // The adjacent segments meet at half power. Their overlapping tails form
    // a soft elbow rather than a bright triangular spike at each bend.
    float windowAt(float x,float len,float w){
      return smoothstep(-w,w,x) - smoothstep(len-w,len+w,x);
    }
    void main(){
      float aa = max(.00005, .52*fwidth(vStroke.x));
      float safety = mix(smoothstep(.12,.49,vLight.z),.56*smoothstep(.51,1.27,vLight.z),uFirst);
      float power = safety * vLight.x;
      if(power < .002) discard;
      vec3 halo = mix(vec3(.113,.132,1.),vec3(1.,.271,.024),vLight.y);
      vec3 col;
      float alpha;
      if(vStroke.z < 0.){
        float r=length(vStroke.xy);
        float spark=exp(-19.*r);
        col=mix(halo,vec3(1.,.88,.63),spark);
        alpha=(spark + .55*exp(-4.5*r))*(1.-smoothstep(.73,1.,r));
      } else {
        float d=abs(vStroke.x), x=vStroke.y, len=vStroke.z;
        float r=vStroke.w*(.44+.56*vLight.w);
        float coverage=min(1.,r/aa);
        float width=max(r,aa);
        float core=(1.-smoothstep(width-.79*aa,width+.79*aa,d))*coverage;
        core*=windowAt(x,len,width*1.32);
        float outer=exp(-d/(3.21*r))*windowAt(x,len,vStroke.w*4.2);
        float center=exp(-d/(.85*r))*windowAt(x,len,vStroke.w*1.85);
        col=mix(halo,vec3(.93,.976,1.),core);
        alpha=1.18*core + .54*outer + .4*center;
      }
      gl_FragColor=vec4(col,clamp(alpha*power,0.,1.));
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
      shock.mesh.scale.setScalar(0.29 + ease(u / 0.7) * 0.69)
      shock.mesh.rotation.y = t * 0.89
      shock.light(t, 0.64, ease(u / 0.2) * ease((1 - u) / 0.79) * (first ? 0.24 : 0.42), first)
      const hidden = t > plan.jump - 0.048 && (!arrived || t < plan.rebuild + 0.015)
      const charge = hidden ? 1 : ease((t - 0.085) / 0.09) * ease((0.635 - t) / 0.09)
      fx.root.visible = true
      fx.skin?.slice(foot, first, hidden ? 1000 : -1000, charge < 0.001 ? 'normal' : 'charge', charge)
    },
    dispose() {
      fx.dispose()
      lines.dispose()
      shock.dispose()
    },
  }
}
