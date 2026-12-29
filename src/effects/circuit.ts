import * as T from 'three'

// One unlit draw per seal. The idle pad and the lifted scan plane use the
// same polar coordinates, so every marking lines up when the scan starts.
const vertex = `
 varying vec2 vUV;
 varying vec3 vEye;
 void main(){
   vUV=uv;
   vec4 eye=modelViewMatrix*vec4(position,1.);
   vEye=eye.xyz;
   gl_Position=projectionMatrix*eye;
 }`
const common = `
 varying vec2 vUV;
 varying vec3 vEye;
 uniform float uTime,uPower,uOpacity,uFirst,uBolt;
 float ink(float d,float w){
   float aa=max(.0006,fwidth(d)*.56);
   float width=max(w,aa*.64);
   return (1.-smoothstep(width-aa,width+aa,abs(d)))*min(1.,w/(aa*.64));
 }
 float cell(float a,float count){return abs(fract(a*count+.5)-.5);}
 float hex(vec2 p){
   p=abs(p);
   return max(dot(p,vec2(.8660254,.5)),p.y);
 }
 void main(){
   // Interpolating the four corner distances leaves the centre of the
   // plane bright when it passes through the viewer's eyes.
   float proximity=mix(1.,smoothstep(.36,.76,length(vEye)),uFirst);
   vec3 cyan=mix(vec3(.015,.64,1.),vec3(1.,.52,.045),uBolt);
   vec3 blue=mix(vec3(.008,.14,1.),vec3(.24,.045,1.),uBolt);
   vec3 frost=mix(vec3(.80,1.,1.),vec3(1.,.97,.74),uBolt);
`
const seal = `
   vec2 p=vUV*2.-1.;
   float r=length(p);
   float a=atan(p.y,p.x)/6.2831853;
   float h=hex(p);
   float d=hex(p.yx);
   float sector=cell(a,6.);
   float moving=cell(a-uTime*.039,3.);
   float density=96.*fwidth(a);
   float steps=mix(1.-smoothstep(.10,.27,cell(a,96.)),.36,smoothstep(.28,.76,density));
   float pins=1.-smoothstep(.09,.12,cell(a,12.));
   float bars=ink(r-.824,.023+.033*pins)*steps;
   float rim=ink(r-.905,.005)+ink(r-.935,.0025)*step(.11,sector);
   float track=ink(r-.747,.014)*step(.07,sector)*step(sector,.415);
   float nodes=ink(r-.9,.027)*step(sector,.032);
   float teeth=ink(r-.526,.006)*step(.18,cell(a+uTime*.023,12.));
   float inner=ink(h-.582,.004)+ink(h-.635,.008)*step(.082,sector)
              +ink(d-.48,.0035)*step(sector,.42);
   float core=ink(h-.264,.008)+ink(h-.21,.004)+ink(r-.082,.012);
   if(uBolt>.5){
     float flash=ink(p.x+.64*p.y+.076,.08)*smoothstep(-.035,.0,p.y)
                 +ink(p.x+.64*p.y-.076,.08)*smoothstep(-.045,-.01,-p.y);
     core=flash*(1.-smoothstep(.20,.41,r))+ink(r-.45,.014)*step(.11,sector);
     inner*=.54;
   }
   float spokes=ink(sector,.008)*step(.26,r)*step(r,.74)
              +ink(sector-.5,.012)*step(.57,r)*step(r,.75);
   float segment=ink(r-.87,.012)*step(.35,moving)
               +ink(r-.404,.015)*step(.25,cell(a+uTime*.068,3.));
   float sweep=pow(1.-moving*2.,3.);
   vec2 grid=abs(fract(p*9.+.5)-.5);
   float lattice=(1.-smoothstep(.012,.045,min(grid.x,grid.y)))*step(h,.57)
              *(1.-smoothstep(.25,.65,fwidth(p.y)*9.))*(1.-uBolt);
   float fade=1.-smoothstep(.93,1.,r);
   float haze=exp(-abs(r-.902)*32.)+.45*exp(-abs(h-.606)*30.)+.24*exp(-r*3.);
   float bright=clamp(.68*rim+segment+.45*inner+core+.7*nodes+sweep*track,0.,1.);
   float fine=clamp(bars+track+teeth+.6*spokes+inner+.27*lattice,0.,1.);
   vec3 col=blue*(.064+.68*haze)+cyan*(.004+fine*.66)+frost*bright;
   col*=.65+.22*sweep+1.35*uPower;
   float alpha=(.22+.7*fine+bright+.49*haze+.14*uPower)*fade;
`
const column = `
   float x=vUV.x,y=1.-vUV.y;
   float lane=floor(x*84.);
   float seed=fract(sin(lane*12.781)*5728.93);
   float dash=cell(x,84.);
   float side=mix(1.-smoothstep(.024,.105,dash),.14,smoothstep(.12,.7,fwidth(x)*84.));
   float heightFade=(1.-smoothstep(.1,.94,y))*smoothstep(0.,.04,y);
   float head=fract(y*.83-uTime*(.49+.38*seed)+seed);
   float ray=side*step(.67,seed)*(.1+.95*pow(head,5.));
   float chips=step(.27,seed)*(1.-smoothstep(.16,.27,dash))*smoothstep(.905,.96,head)*(1.-smoothstep(.96,1.,head));
   float band=exp(-abs(y-.065)*37.);
   float line=ink(y-.064,.005);
   float fringe=exp(-abs(y-.065)*7.);
   vec3 col=blue*.43+cyan*(.3*fringe+band+ray)+frost*(line+chips);
   float alpha=heightFade*(.12+.71*ray+.96*chips+.21*fringe)+.56*band+line;
`
const finish = `
   gl_FragColor=vec4(col,clamp(alpha,0.,1.)*uOpacity*proximity);
   #include <colorspace_fragment>
 }`
export function panel(kind: 'gate' | 'scan' | 'column', bolt = false) {
  const tube = kind === 'column'
  const geo = tube
    ? new T.CylinderGeometry(1, 1, 1, 80, 1, true).translate(0, -0.435, 0)
    : new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const uniforms = {
    uTime: { value: 0 },
    uPower: { value: 0 },
    uOpacity: { value: 1 },
    uFirst: { value: 0 },
    uBolt: { value: bolt ? 1 : 0 },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: common + (tube ? column : seal) + finish,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
    blending: kind === 'gate' ? T.NormalBlending : T.AdditiveBlending,
  })
  mat.forceSinglePass = true
  const mesh = new T.Mesh(geo, mat)
  mesh.name = 'transit-' + kind
  mesh.raycast = () => {}
  mesh.renderOrder = kind === 'gate' ? 1 : 3
  function light(t: number, power: number, opacity: number, first = false) {
    mesh.visible = opacity > 0.002
    uniforms.uTime.value = t
    uniforms.uPower.value = power
    uniforms.uFirst.value = first ? 1 : 0
    uniforms.uOpacity.value = opacity
  }
  return {
    mesh,
    light,
    dispose() {
      mesh.removeFromParent()
      geo.dispose()
      mat.dispose()
    },
  }
}
