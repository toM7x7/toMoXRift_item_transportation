// Review set only. One unlit plane under the item, including the distant
// light reflected in the paving. Never imported from the federation entry.
export function Gallery() {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.002}>
      <planeGeometry args={[30, 30]} />
      <shaderMaterial
        vertexShader={`
          varying vec2 p;
          void main(){
            vec4 world=modelMatrix*vec4(position,1.);
            p=world.xz;
            gl_Position=projectionMatrix*viewMatrix*world;
          }`}
        fragmentShader={`
          varying vec2 p;
          float gauss(vec2 d){return exp(-dot(d,d));}
          void main(){
            vec2 tile=p/vec2(1.78,1.28)+.5;
            vec2 line=abs(fract(tile)-.5);
            vec2 seam=smoothstep(.495-fwidth(tile)*.8,.501+fwidth(tile),line);
            float falloff=1.-smoothstep(2.,13.,-p.y);
            float key=gauss((p-vec2(0.,-1.7))*vec2(.19,.29));
            float side=gauss((vec2(abs(p.x),p.y)-vec2(1.77,0.))*vec2(.83,1.05));
            vec3 c=vec3(.013,.021,.068)+vec3(.124,.156,.207)*key+vec3(.037,.069,.078)*side;
            c*=1.-max(seam.x,seam.y)*.18;
            // Distant, out-of-focus lights on the far bank.
            vec2 lamp=vec2(abs(p.x)-5.42,p.y+6.45);
            c+=vec3(.46,.30,.17)*gauss(lamp*vec2(4.6,3.6));
            c+=vec3(.26,.13,.08)*gauss(lamp*vec2(1.35,.56));
            c+=vec3(.11,.071,.053)*gauss((lamp-vec2(-1.45,2.45))*vec2(3.,.94));
            c+=vec3(.11,.12,.20)*gauss(vec2(.24*p.x,.35*(p.y+8.)));
            gl_FragColor=vec4(mix(vec3(.012,.019,.094),c,falloff),1.);
          }`}
      />
    </mesh>
  )
}
