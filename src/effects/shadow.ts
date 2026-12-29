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

// The two pools share a polar grid. Height and radial slope are evaluated
// together at the vertices so shallow viewing angles still show a silhouette.
function pool(surface: T.RingGeometry, rising: boolean) {
  const phase = { value: 0 },
    power = { value: 0 },
    lift = { value: 1 }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uPhase: phase, uPower: power, uLift: lift, uRise: { value: rising ? 1 : 0 } },
    vertexShader: `
      uniform float uPhase, uLift, uRise;
      varying vec3 vEye, vNormal;
      varying vec4 vWater;
      // Gaussian profile, with its derivative in radius.
      vec2 ridge(float delta, float width){
        float x=delta/width;
        return vec2(1.,-1.3863*x/width)*exp2(-x*x);
      }
      void main(){
        vec2 p=position.xz;
        float r=length(p);
        vec2 radial=p/max(.0001,r);
        float a=atan(p.y,p.x);
        float t=uPhase;
        float travel=smoothstep(0.,1.,t);
        float pulse=smoothstep(.02,.34,t)*(1.-smoothstep(.68,1.03,t));
        float bend=sin(3.*a+.7*t)+.52*sin(7.*a-1.65*t)+.27*cos(13.*a+2.*t);
        float edge=r-.782+.034*bend+.013*sin(17.*a+2.*t);
        float d=r*(1.+.029*bend);
        // Entry draws a lip inwards as the cavity closes. Emergence bulges
        // at the centre first and then pushes a sheet outwards.
        float lip=mix(.35-.255*travel,.07+.45*travel,uRise);
        // The fingers move around the lip as it opens and closes. Include
        // their angular slope so a crest reflects along both flanks.
        float curl=3.*a+.8*t;
        float angle=7.*a+sin(curl)+1.36*t+2.4*uRise;
        float lobes=.5+.5*sin(angle);
        float envelope=.61+.39*cos(3.*a-1.2*t);
        float fingers=lobes*lobes*envelope;
        vec2 profile=ridge(d-lip,.063+.012*uRise)*pulse;
        vec2 sheet=profile*(.045+.056*fingers);
        float angular=lobes*cos(angle)*(7.+3.*cos(curl))*envelope
          -1.17*lobes*lobes*sin(3.*a-1.2*t);
        angular*=.056*profile.x*uLift*smoothstep(.02,.12,r)/max(.09,r);
        sheet+=ridge(d,.19)*(.13*uRise*smoothstep(.02,.24,t)*(1.-smoothstep(.24,.56,t)));
        // The surface rebounds as the cavity closes. A low final wake at
        // ankle height joins the feet to the pool as they come back through.
        float recoil=smoothstep(.62,.8,t)*(1.-smoothstep(.8,1.13,t));
        sheet+=ridge(d-.145*uRise,.101-.044*uRise)*recoil*mix(.114,.022,uRise);
        float touch=mix(t,1.-t,uRise);
        sheet+=.024*ridge(d-.155-.31*touch,.048)*(1.-smoothstep(.0,.26,abs(touch)));
        // A front and two trailing crests spread across the undisturbed surface.
        float q=d-.14-.87*t+.06*uRise;
        vec2 wave=ridge(q,.053)+.64*ridge(q+.155,.048)+.35*ridge(q+.296,.046);
        wave*=.019*smoothstep(.06,.32,t)*(1.-smoothstep(.91,1.25,t))*smoothstep(.02,.23,r);
        // A small precursor travels out before the head breaks the surface.
        // It leads the eye to the second pool during the hidden interval.
        float lead=uRise*smoothstep(-.32,-.13,t)*(1.-smoothstep(.04,.27,t));
        float front=d-.36-.98*t;
        wave+=lead*smoothstep(.01,.11,r)*(.026*ridge(front,.05)+.012*ridge(front+.112,.043));
        vec2 water=(sheet+wave+.013*ridge(edge+.04,.031))*uLift;
        water*=1.-smoothstep(.726,.812,r);
        vec4 point=modelMatrix*vec4(p.x,water.x,p.y,1.);
        vEye=cameraPosition-point.xyz;
        vec2 slope=radial*water.y+vec2(-radial.y,radial.x)*angular;
        vNormal=vec3(-slope.x,1.,-slope.y);
        vWater=vec4(edge,q,water.x,.5+.5*sin(5.*a+1.25*bend+2.*t));
        gl_Position=projectionMatrix*viewMatrix*point;
      }
    `,
    fragmentShader: `
      uniform float uPower,uPhase;
      varying vec3 vEye, vNormal;
      varying vec4 vWater;
      void main(){
        float edge=vWater.x;
        float width=max(.004,.70*fwidth(edge));
        float mask=1.-smoothstep(-width,width,edge);
        float rim=1.-smoothstep(.0,.014+width,abs(edge));
        float fringe=1.-smoothstep(.0,.085+width,abs(edge));
        float alpha=(mask+.58*fringe*(1.-mask))*smoothstep(.0,.25,uPower);
        vec3 n=normalize(vNormal);
        vec3 dir=reflect(-normalize(vEye),n);
        // Broaden thin reflections to the pixel footprint at grazing angles,
        // reducing their intensity so they do not turn into a white sheet.
        float band=.042+min(.155,.36*fwidth(dir.y));
        float waveBand=.009+.56*fwidth(vWater.y);
        if(alpha<.003)discard;
        float slope=1.-n.y;
        float crest=smoothstep(.002,.052,vWater.z);
        float shine=exp2(-170.*(dir.y-.57)*(dir.y-.57));
        float strip=(dir.y-.84)/band;
        float gleam=exp2(-strip*strip)*.042/band;
        float slip=vWater.w;
        float damp=smoothstep(.003,.103,slope+.013*crest);
        vec3 iris=vec3(.285,.105,.67);
        vec3 silver=vec3(.77,.68,1.);
        vec3 ink=vec3(.00065,.00038,.0021);
        vec3 col=ink+iris*(.013*fringe+(.127+.76*slip*slip)*rim*.016/(width+.016));
        col+=iris*(.042*crest+.049*slope+.24*shine*damp)*(.31+.69*slip);
        col+=silver*(.72*gleam+.034*shine)*damp*(.17+.83*slip);
        float q=vWater.y/waveBand;
        float pulse=smoothstep(.05,.31,uPhase)*(1.-smoothstep(.62,.83,uPhase));
        col+=iris*exp2(-q*q)*pulse*(.06+.43*slip*slip)*.009/waveBand;
        gl_FragColor=vec4(col,alpha);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new T.Mesh(surface, mat)
  mesh.name = 'shadow-pool'
  mesh.raycast = () => {}
  mesh.renderOrder = 5
  return {
    mesh,
    show(pos: T.Vector3, t: number, size: number, radius: number, first: boolean) {
      mesh.visible = size > 0.003
      mesh.position.copy(pos)
      mesh.position.y += 0.026
      mesh.scale.setScalar((0.035 + 0.965 * size) * radius)
      phase.value = t
      power.value = size
      lift.value = first ? 0.58 : 1
    },
    dispose() {
      mesh.removeFromParent()
      mat.dispose()
    },
  }
}

export function shadow(ctx: VisualContext): Visual {
  const { foot, plan, height, origin, end, pad, seed } = ctx
  const surface = new T.RingGeometry(0.0001, 0.97, 96, 32).rotateX(-Math.PI / 2)
  const from = pool(surface, false),
    to = pool(surface, true)
  const rng = random(seed)
  const count = 38
  const geometry = new T.SphereGeometry(1, 7, 5)
  const material = new T.ShaderMaterial({
    toneMapped: false,
    vertexShader: `
      varying vec3 v;
      void main(){
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        v=normalMatrix*mat3(instanceMatrix)*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 v;
      void main(){
        vec3 n=normalize(v);
        float rim=1.-clamp(n.z,0.,1.);
        float gloss=smoothstep(.79,.98,dot(n,vec3(-.5,.61,.61)));
        gl_FragColor=vec4(vec3(.005,.002,.014)+vec3(.22,.094,.43)*rim*rim
                          +vec3(.74,.61,1.)*gloss,1.);
        #include <colorspace_fragment>
      }`,
  })
  const spray = new T.InstancedMesh(geometry, material, count)
  spray.frustumCulled = false
  spray.raycast = () => {}
  const tmp = new T.Object3D()
  const upward = new T.Vector3(0, 1, 0),
    velocity = new T.Vector3()
  // Small families break from the rim at different times, with each bead
  // following one ballistic arc. Nothing jumps between the two pools.
  const droplets = Array.from({ length: count }, (_, i) => {
    const group = Math.floor(i / 5)
    const a = group * 2.4 + (rng() - 0.5) * 0.56
    return {
      x: Math.sin(a),
      z: Math.cos(a),
      launch: 0.115 + 0.188 * (1 + Math.cos(group * 3.76)) + 0.046 * rng(),
      duration: 0.225 + rng() * 0.299,
      width: 0.006 + rng() ** 2 * 0.016,
      reach: 0.135 + rng() * 0.288,
    }
  })
  const fx = transfer(ctx, 'shadow-stream')
  fx.root.add(from.mesh, to.mesh, spray)
  const radius = Math.min(1.72, Math.max(1.08, height * 0.645))
  const entry = new T.Vector3()
  const sinkTime = plan.jump - 0.42,
    riseTime = plan.end - plan.rebuild - 0.35
  return {
    frame(t, arrived, first) {
      const s = shadowAt(t, arrived, plan, height)
      const sink = (t - 0.29) / sinkTime,
        rise = (t - plan.rebuild) / riseTime
      entry.lerpVectors(pad, origin, ease(t / 0.31))
      from.show(entry, sink, s.spread, radius, first)
      to.show(end, rise, s.emerge, radius, first)
      const rising = t >= plan.jump
      const elapsed = rising ? t - plan.rebuild : t - 0.29
      const span = rising ? riseTime : sinkTime
      spray.position.copy(rising ? end : entry)
      let live = 0
      for (const m of droplets) {
        const u = (elapsed - m.launch * span) / m.duration
        if (u <= 0 || u >= 1) continue
        const start = rising ? 0.07 + 0.45 * ease(m.launch) : 0.35 - 0.255 * ease(m.launch)
        const reach = m.reach * (rising ? 1.16 : 0.83)
        const r = radius * (start + reach * u)
        const jump = 4.905 * m.duration ** 2 * (first ? 0.48 : 1)
        const width = m.width * ease(u * 7) * ease((1 - u) * 4.2)
        velocity.set(m.x * reach * radius, jump * (1 - 2 * u), m.z * reach * radius)
        tmp.position.set(m.x * r, 0.026 + jump * u * (1 - u), m.z * r)
        tmp.quaternion.setFromUnitVectors(upward, velocity.normalize())
        tmp.scale.set(width, width * (1 + 0.85 * Math.abs(1 - 2 * u)), width)
        tmp.updateMatrix()
        spray.setMatrixAt(live++, tmp.matrix)
      }
      spray.count = live
      spray.visible = live > 0
      if (live) spray.instanceMatrix.needsUpdate = true
      const wash = ease((t - 0.08) / 0.22) * ease((plan.end - 0.085 - t) / 0.26)
      fx.root.visible = true
      fx.skin?.submerge(foot, first, s.depth, wash > 0.001, wash)
      fx.root.userData.depth = s.depth
      fx.root.userData.pass = arrived ? 'rise' : 'sink'
    },
    dispose() {
      fx.dispose()
      from.dispose()
      to.dispose()
      surface.dispose()
      spray.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
