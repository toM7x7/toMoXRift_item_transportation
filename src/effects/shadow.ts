import * as T from 'three'
import { ease, random, type Timing } from '../transit.ts'
import { transfer } from './transfer.ts'
import type { Visual, VisualContext } from './bloom.ts'

// Keep the body below both floors until XRift acknowledges the new position.
export function shadowAt(t: number, arrived: boolean, plan: Timing, height: number) {
  const down = ease((t - 0.29) / (plan.jump - 0.42))
  const up = arrived ? ease((t - plan.rebuild) / (plan.end - plan.rebuild - 0.35)) : 0
  const depth = (height * 1.16 + 0.17) * (arrived ? 1 - up : down)
  const spread = ease(t / 0.5) * ease((plan.jump + 0.21 - t) / 0.37)
  const emerge = ease((t - plan.jump + 0.19) / 0.4) * ease((plan.end - t) / 0.48)
  return { depth, spread, emerge, ink: t >= 0.23 && t < plan.end - 0.27, down, up }
}

// The black centre stays opaque even in a brightly lit world. Two small
// travelling ripples and curling, broken edges stay legible on dark floors.
function pool() {
  const uTime = { value: 0 },
    uPower = { value: 0 }
  const plane = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uTime, uPower },
    vertexShader: `
  varying vec2 v;
  void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
 `,
    fragmentShader: `
  varying vec2 v;
  uniform float uTime,uPower;
  void main(){
   float r=length(v);
   float a=atan(v.y,v.x);
   float t=uTime;
   float swirl=a-r*1.7+.53*t;
   float wave=.035*sin(5.*swirl+t)+.025*cos(9.*a-3.*t)+.018*cos(18.*swirl-2.*t);
   float d=r+.6*wave+.032*sin(3.*a-2.*t);
   float edge=.76+.045*sin(7.*a+4.*r-t)+.03*cos(17.*swirl+t);
   float z=d-edge;
   float mask=1.-smoothstep(-.01,.022,z);
   float wakes=pow(max(0.,cos(d*37.-7.*t+sin(3.*swirl))),16.)*smoothstep(.16,.64,d);
   float slip=pow(max(0.,cos(a*4.+r*16.-t*2.)),4.);
   float rim=exp(-abs(z)*79.);
   float haze=exp(-abs(z)*24.);
   float splatter=step(.0,z)*smoothstep(.76,.99,sin(31.*swirl+cos(48.*a))*cos(47.*r-2.*t));
   vec3 ink=vec3(.00045,.00022,.0016);
   vec3 gleam=vec3(.43,.19,.94);
   vec3 col=ink+gleam*(rim*(.23+.72*slip)+.08*haze+.11*wakes*(1.-slip)+.23*splatter);
   float alpha=clamp(mask+.55*haze+.91*splatter,0.,1.)*(1.-smoothstep(.89,1.,r));
   gl_FragColor=vec4(col,alpha*smoothstep(.0,.32,uPower));
   #include <colorspace_fragment>
  }`,
  })
  const mesh = new T.Mesh(plane, mat)
  mesh.name = 'shadow-pool'
  mesh.raycast = () => {}
  mesh.renderOrder = 5
  return {
    mesh,
    show(pos: T.Vector3, t: number, power: number, radius: number) {
      mesh.visible = power > 0.003
      mesh.position.copy(pos)
      mesh.position.y += 0.026
      mesh.scale.setScalar((0.035 + 0.965 * power) * radius)
      uTime.value = t
      uPower.value = power
    },
    dispose() {
      mesh.removeFromParent()
      plane.dispose()
      mat.dispose()
    },
  }
}

export function shadow(ctx: VisualContext): Visual {
  const { foot, plan, height, origin, end, pad, seed } = ctx
  const from = pool(),
    to = pool()
  const rng = random(seed)
  const count = 44
  const geometry = new T.OctahedronGeometry(1, 0)
  const material = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
  const spray = new T.InstancedMesh(geometry, material, count)
  spray.frustumCulled = false
  spray.raycast = () => {}
  const tmp = new T.Object3D()
  const motes = Array.from({ length: count }, (_, i) => {
    spray.setColorAt(i, new T.Color(i % 7 === 0 ? 0xccabff : i % 4 === 0 ? 0x663799 : 0x0a0417))
    return {
      angle: rng() * 6.28,
      phase: rng(),
      size: 0.007 + rng() * 0.019,
      radius: 0.31 + 0.49 * rng(),
      rise: 0.06 + rng() * 0.41,
    }
  })
  const fx = transfer(ctx, 'shadow-stream')
  fx.root.add(from.mesh, to.mesh, spray)
  const size = Math.min(1.82, Math.max(1.17, height * 0.72))
  const entry = new T.Vector3()
  return {
    frame(t, arrived, first) {
      const s = shadowAt(t, arrived, plan, height)
      entry.lerpVectors(pad, origin, ease(t / 0.31))
      if (!arrived && t < plan.jump) entry.lerp(foot, ease(t / 0.31))
      from.show(entry, t, s.spread, size)
      to.show(end, t + 0.79, s.emerge, size)
      const rising = t >= plan.jump
      const power = rising ? s.emerge : s.spread
      spray.position.copy(rising ? end : entry)
      spray.visible = power > 0.05
      if (spray.visible) {
        for (let i = 0; i < count; i++) {
          const m = motes[i],
            u = (t * 1.45 + m.phase) % 1
          const arc = Math.sin(Math.PI * u)
          const a = m.angle + 0.65 * u + t * 0.26
          const r = power * (m.radius + (rising ? u : 1 - u) * 0.11)
          const w = m.size * arc * power
          tmp.position.set(Math.sin(a) * r, 0.03 + arc * m.rise * power * (first ? 0.48 : 1), Math.cos(a) * r)
          tmp.rotation.set(u * 0.52, a, u - 0.5)
          tmp.scale.set(w, w * (1 + 3.8 * arc), w)
          tmp.updateMatrix()
          spray.setMatrixAt(i, tmp.matrix)
        }
        spray.instanceMatrix.needsUpdate = true
      }
      fx.skin?.submerge(foot, first, s.depth, s.ink)
      fx.root.userData.depth = s.depth
      fx.root.userData.pass = arrived ? 'rise' : 'sink'
    },
    dispose() {
      fx.dispose()
      from.dispose()
      to.dispose()
      spray.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
