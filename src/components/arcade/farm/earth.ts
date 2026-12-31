import * as T from "three";
import { sites, type Garden } from "./garden";
// Coastline fallback during loading. Natural Earth 1:110m, public domain.
import spans from "./land.json";

export const rad = Math.PI / 180;

function coastline() {
  const data = new Uint8Array(360 * 180 * 4);
  for (let y = 0; y < 180; y++) {
    const row = spans[y];
    for (let x = 0; x < 360; x++) {
      let land = false;
      for (let i = 0; i < row.length; i += 2)
        if (x - 180 >= row[i] && x - 180 <= row[i + 1]) land = true;
      data.set(land ? [102, 133, 77, 255] : [14, 55, 115, 255], (360 * y + x) * 4);
    }
  }
  const map = new T.DataTexture(data, 360, 180);
  map.needsUpdate = true;
  return map;
}

// All the atlas textures use display-space RGB. Keep the lighting and
// atmospheric scattering in the same space and output directly to the canvas.
const vertexShader = `
varying vec2 tex;
varying vec3 n, eye;
void main(){
  vec4 pos=modelViewMatrix*vec4(position,1.);
  n=normalMatrix*normal;
  eye=-pos.xyz;
  tex=uv;
  gl_Position=projectionMatrix*pos;
}`;
const header = `
varying vec2 tex;
varying vec3 n, eye;
uniform vec3 sun;
uniform sampler2D day, night, clouds, moon, stars;
uniform float drift;
`;

export function makeEarth(scene: T.Scene, reduced: () => boolean) {
  const root = new T.Group(),
    planet = new T.Group();
  root.add(planet);
  scene.add(root);
  const fallback = coastline();
  const textures: T.Texture[] = [fallback];
  const loader = new T.TextureLoader();
  let disposed = false;
  function atlas(name: string, initial: T.Texture | null = null) {
    const slot: { value: T.Texture | null } = { value: initial };
    const texture = loader.load("/arcade/earth/2k_" + name + ".jpg", (t) => {
      if (disposed) return;
      t.wrapS = T.RepeatWrapping;
      slot.value = t;
    });
    textures.push(texture);
    return slot;
  }
  const uniforms = {
    day: atlas("earth_daymap", fallback),
    night: atlas("earth_nightmap"),
    clouds: atlas("earth_clouds"),
    moon: atlas("moon"),
    stars: atlas("stars_milky_way"),
    drift: { value: 0 },
    sun: { value: new T.Vector3() },
  };
  function sphere(radius: number, fragment: string, options: T.ShaderMaterialParameters = {}) {
    const geometry = new T.SphereGeometry(radius, 128, 80).rotateY(-Math.PI / 2);
    return new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader: header + fragment,
        uniforms,
        ...options,
      }),
    );
  }
  const surface = sphere(
    3,
    `
 void main(){
  vec3 N=normalize(n), V=normalize(eye);
  float light=dot(N,sun);
  float lit=smoothstep(-.16,.26,light);
  vec3 base=texture2D(day,tex).rgb;
  float ocean=smoothstep(.025,.13,base.b-base.r);
  vec3 cities=texture2D(night,tex).rgb*vec3(1.4,1.05,.82);
  float shadow=texture2D(clouds,tex+vec2(drift-.002,.001)).r;
  float spec=pow(max(dot(normalize(V+sun),N),0.),64.);
  vec3 noon=(base*vec3(1.07,1.12,1.17)+ocean*vec3(.01,.06,.14))*
    (.48+.62*sqrt(max(0.,light)))*(1.-shadow*.42)+ocean*spec*vec3(.58,.58,.52);
  vec3 color=mix(cities+base*.065,noon,lit);
  float edge=1.-max(0.,dot(V,N));
  color+=vec3(.16,.51,1.)*(.09+pow(edge,2.9)*1.15)*(.22+.78*lit);
  gl_FragColor=vec4(color,1.);
 }`,
  );
  const weather = sphere(
    3.027,
    `
 void main(){
  float light=dot(normalize(n),sun);
  float cover=texture2D(clouds,tex+vec2(drift,0.)).r;
  vec3 tint=mix(vec3(.055,.11,.22),vec3(1.05,1.08,1.12),smoothstep(-.14,.68,light));
  gl_FragColor=vec4(tint, min(1.,cover*1.2));
 }`,
    { transparent: true, depthWrite: false },
  );
  const air = sphere(
    3.17,
    `
 void main(){
  float thickness=smoothstep(0.,.32,-dot(normalize(n),normalize(eye)));
  float light=smoothstep(-.55,.48,dot(normalize(n),sun));
  gl_FragColor=vec4(vec3(.11,.47,1.),thickness*thickness*(.15+.75*light));
 }`,
    { transparent: true, side: T.BackSide, depthWrite: false, blending: T.AdditiveBlending },
  );
  planet.add(surface, weather, air);
  const sky = sphere(
    76,
    `
 void main(){
   vec3 space=texture2D(stars,tex).rgb;
   gl_FragColor=vec4(space*vec3(.77,.9,1.18)+vec3(.003,.009,.032),1.);
 }`,
    { side: T.BackSide, depthWrite: false },
  );
  const moon = sphere(
    0.36,
    `
 void main(){
  float light=dot(normalize(n),sun);
  gl_FragColor=vec4(texture2D(moon,tex).rgb*(.065+1.42*sqrt(max(0.,light)))+vec3(.02,.03,.065),1.);
 }`,
  );
  root.add(sky, moon);
  const markers = sites.map((site) => {
    const marker = new T.Group();
    marker.rotation.set(0, site.lon * rad, 0);
    marker.rotateX(-site.lat * rad);
    marker.translateZ(3.045);
    const dot = new T.Mesh(new T.SphereGeometry(0.042, 12, 8), new T.MeshBasicMaterial());
    const ring = new T.Mesh(
      new T.RingGeometry(0.078, 0.09, 48),
      new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    const target = new T.Mesh(
      new T.SphereGeometry(0.145, 8, 6),
      new T.MeshBasicMaterial({ visible: false }),
    );
    marker.add(dot, ring, target);
    planet.add(marker);
    return { marker, dot, ring, target };
  });
  const targets = markers.map((m) => m.target);
  return {
    root,
    planet,
    surface,
    targets,
    dispose() {
      disposed = true;
      textures.forEach((t) => t.dispose());
    },
    animate(
      time: number,
      index: number,
      aspect: number,
      garden: Garden,
      span: number,
      zoom: number,
      darkness: number,
    ) {
      const t = reduced() ? 0 : time;
      uniforms.drift.value = t * 0.0014;
      uniforms.sun.value
        .set(-0.87, 0.35, 0.53 + 0.29 * Math.sin(t * 0.065) - 1.55 * darkness)
        .normalize();
      sky.rotation.set(0.25, 1.85 + t * 0.001, 0.36);
      moon.position.set(span * aspect * 0.71, span * 0.64, 0);
      moon.scale.setScalar(span * 0.24);
      moon.rotation.y = t * 0.018;
      markers.forEach(({ marker, ring, dot }, i) => {
        const selected = i === index;
        marker.visible = zoom < 0.75;
        dot.material.color.set(
          selected ? "#ffcd68" : garden.cities[i].departed !== null ? "#53ffe6" : "#e5f6ff",
        );
        dot.scale.setScalar(selected ? 1.35 : 0.84);
        ring.material.color.copy(dot.material.color);
        ring.material.opacity = selected ? 0.96 : 0.6;
        ring.scale.setScalar(selected ? 1.45 + Math.sin(t * 3) * 0.22 : 0.84);
      });
    },
  };
}
