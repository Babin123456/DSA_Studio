import * as T from "three";

const noise = `
float hash(vec2 p) {
 vec3 p3=fract(p.xyx*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 i=floor(p), f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p) {
 float v=0.;
 for (int i=0;i<5;i++){
  v+=noise(p)*exp2(-float(i+1));
  p=mat2(1.6,1.2,-1.2,1.6)*p+8.2;
 }
 return v;
}
`;

const vertexShader = `
 varying vec3 pos;
 void main(){
   pos=(modelMatrix*vec4(position,1.)).xyz;
   gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
 }
`;

export function landscape(root: T.Group) {
  const uniforms = {
    time: { value: 0 },
    rain: { value: 0 },
    river: { value: new T.Color() },
    night: { value: 0 },
  };
  const sky = new T.Mesh(
    new T.SphereGeometry(76, 36, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader,
      fragmentShader:
        noise +
        `
    varying vec3 pos;
    uniform float time,rain,night;
    void main(){
       vec3 ray=normalize(pos-cameraPosition);
       float up=max(.0,ray.y);
       vec3 clear=mix(vec3(.94,.94,.84),vec3(.14,.52,.88),smoothstep(0.,.55,up));
       vec2 p=ray.xz/(.08+up)*1.75+time*.032;
       float cloud=smoothstep(.45-.16*rain,.68,fbm(p));
       vec3 sky=mix(clear,vec3(1.,.995,.95),cloud);
       float sun=max(dot(normalize(vec3(-.62,.33,-.72)),ray),0.);
       sky+=vec3(.92,.6,.25)*(pow(sun,18.)*.5+pow(sun,1000.));
       sky=mix(sky,sky*.56+vec3(.17,.21,.27),rain);
       vec3 dusk=mix(vec3(.19,.23,.43),vec3(.012,.03,.09),smoothstep(0.,.42,up));
       dusk+=.06*cloud+step(.998,hash(floor(ray.xy*540.)))*(1.-cloud)*.8;
       gl_FragColor=vec4(mix(sky,dusk,night),1.);
    }`,
    }),
  );
  const water = new T.Mesh(
    new T.PlaneGeometry(100, 100),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader:
        noise +
        `
   varying vec3 pos;
   uniform float time,rain,night;
   uniform vec3 river;
   void main(){
    vec3 v=normalize(cameraPosition-pos);
    vec2 uv=pos.xz*vec2(1.5,6.);
    float a=fbm(uv+time*.98);
    float b=fbm(uv*1.8-time*1.45);
    vec3 n=normalize(vec3((a-.5)*.45,1.,(b-.5)*.68));
    float edge=pow(1.-max(0.,dot(v,n)),3.);
    vec3 reflection=reflect(-v,n);
    float glint=pow(max(dot(reflection,normalize(vec3(-.55,.47,-.76))),0.),96.);
    vec3 tint=mix(river,vec3(.11,.61,.59),smoothstep(.15,.89,a+b*.29));
    vec3 color=mix(tint,vec3(.74,.92,1.),edge)+vec3(.65,.59,.38)*glint;
    float foam=1.-smoothstep(.0,.13,abs(pos.z-3.73-a*.16));
    color+=foam*.36;
    color=mix(color,vec3(.43,.52,.61),rain*.31);
    // Break the light from the far bank into narrow moving streaks.
    float bank=pos.x-v.x*(pos.z-3.7)/max(.2,v.z);
    float scatter=noise(vec2(bank*3.+(a-.5)*3.,0.));
    float streak=smoothstep(.55,.85,scatter)*smoothstep(.34,.69,b);
    vec3 nightWater=color*vec3(.12,.21,.44)+vec3(.02,.025,.08);
    nightWater+=mix(vec3(1.,.54,.19),vec3(.28,.66,1.),step(.6,a))*streak;
    color=mix(color,nightWater,night);
    gl_FragColor=vec4(mix(color,mix(vec3(.82,.9,.93),vec3(.08,.14,.27),night),smoothstep(16.,46.,length(pos-cameraPosition))),1.);
   }`,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  root.add(sky, water);
  // Continuous ridges surround the valley. The central strip stays flat for roads.
  const geo = new T.PlaneGeometry(104, 104, 144, 144).rotateX(-Math.PI / 2);
  const positions = geo.getAttribute("position");
  const colors = new T.BufferAttribute(new Float32Array(positions.count * 3), 3);
  geo.setAttribute("color", colors);
  const terrain = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true }));
  terrain.receiveShadow = true;
  root.add(terrain);
  let seed = -1;
  function terrainFor(index: number) {
    const summer = ["#6c9849", "#a6ac4f", "#91ac5e", "#c8ae62", "#48955f", "#cb914f"][index];
    uniforms.river.value.setRGB(0.03, 0.24 + 0.025 * index, 0.43 + 0.016 * index);
    const grass = new T.Color(summer),
      rock = new T.Color("#717a78"),
      snow = new T.Color("#f6fcff"),
      c = new T.Color();
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i),
        z = positions.getZ(i);
      const far = T.MathUtils.smoothstep(Math.max(Math.abs(x) - 14, -z - 10, z - 18), 0, 20);
      const u = x * 0.18 + index * 2,
        v = z * 0.17;
      const ridge =
        Math.sin(u) * Math.cos(v) +
        0.42 * Math.sin(v * 2 + u * 1.8) +
        0.18 * Math.cos(5 * u - v * 6);
      const height = far * (6 + index * 0.31 + ridge * 3.8 + Math.sin(i * 361.3) * 0.51);
      const shore =
        T.MathUtils.smoothstep(z, 2.8, 4.8) *
        (1 - T.MathUtils.smoothstep(z + Math.sin(u * 3), 14, 18));
      positions.setY(i, 0.2 + height - shore * 1.6);
      c.copy(grass)
        .lerp(rock, T.MathUtils.smoothstep(height, 2, 9))
        .lerp(snow, T.MathUtils.smoothstep(height, 9, 11));
      c.multiplyScalar(0.93 + 0.12 * Math.sin(i * 83.7));
      colors.setXYZ(i, c.r, c.g, c.b);
    }
    positions.needsUpdate = colors.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }
  const drops = new Float32Array(1000 * 6);
  for (let i = 0; i < drops.length; i += 6) {
    drops[i] = Math.random() * 26 - 13;
    drops[i + 1] = Math.random() * 13;
    drops[i + 2] = Math.random() * 22 - 9;
    drops[i + 3] = drops[i] + 0.035;
    drops[i + 4] = drops[i + 1] - 0.27;
    drops[i + 5] = drops[i + 2];
  }
  const rain = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: "#def7ff",
      opacity: 0.44,
      transparent: true,
      depthWrite: false,
    }),
  );
  rain.geometry.setAttribute("position", new T.BufferAttribute(drops, 3));
  root.add(rain);
  return (index: number, t: number, storm: number, reduced: boolean, night: number) => {
    if (index !== seed) {
      terrainFor(index);
      seed = index;
    }
    uniforms.time.value = t;
    uniforms.rain.value = storm;
    uniforms.night.value = night;
    rain.visible = storm > 0.02 && !reduced;
    if (rain.visible) {
      rain.position.set(Math.sin(t * 0.65), 0, 0);
      rain.material.opacity = (0.46 - night * 0.24) * storm;
      const attr = rain.geometry.getAttribute("position");
      for (let i = 0; i < drops.length; i += 6) {
        const y = 13 - ((i * 1.758 + t * 11) % 13);
        attr.setY(i / 3, y);
        attr.setY(i / 3 + 1, y - 0.27);
      }
      attr.needsUpdate = true;
    }
  };
}
