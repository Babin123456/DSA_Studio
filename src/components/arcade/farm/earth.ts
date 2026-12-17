import * as T from "three";
import { forest, peaks, cloud } from "./models";
import { sites } from "./garden";
import { sky } from "../scene";
// Longitude crossings at each degree of latitude, south to north, derived from
// Natural Earth 1:110m land (public domain). https://www.naturalearthdata.com/
import spans from "./land.json";

export const rad = Math.PI / 180;
const radius = 3;
function isLand(lon: number, lat: number) {
  const row = spans[Math.min(179, Math.max(0, Math.floor(lat + 90)))];
  for (let i = 0; i < row.length; i += 2) {
    if (lon < row[i]) return false;
    if (lon <= row[i + 1]) return true;
  }
  return false;
}

export function siteFrame(lon: number, lat: number, height = 3.1) {
  const frame = new T.Group();
  frame.rotation.set(Math.PI / 2 - lat * rad, lon * rad, 0, "YXZ");
  frame.position.set(0, height, 0).applyQuaternion(frame.quaternion);
  return frame;
}

function globe() {
  const geometry = new T.IcosahedronGeometry(radius, 52);
  const vertices = geometry.getAttribute("position");
  const colors = new Float32Array(vertices.count * 3);
  const p = new T.Vector3(),
    color = new T.Color();
  for (let i = 0; i < vertices.count; i++) {
    p.fromBufferAttribute(vertices, i).normalize();
    const lon = Math.atan2(p.x, p.z) / rad,
      lat = Math.asin(p.y) / rad;
    const land = isLand(lon, lat);
    const v =
      Math.sin(lon * 0.21 + lat * 0.15) * Math.cos(lat * 0.23) +
      0.5 * Math.sin(lon * 0.44 - lat * 0.31);
    const ice = lat < -65 || lat > 72 || (lat > 60 && lon < -22 && lon > -52);
    const arid =
      (lat > 12 && lat < 32 && lon < 56 && lon > -18) ||
      (lon > 115 && lon < 147 && lat < -19 && lat > -32);
    let height = radius;
    if (land || Math.abs(lat) > 83) {
      height += 0.087 + v * 0.018;
      color.set(
        ice
          ? "#e8fbff"
          : arid
            ? "#f7c878"
            : Math.abs(lat) < 16
              ? "#45bd64"
              : lat > 54
                ? "#4dbe91"
                : "#94d752",
      );
      color.offsetHSL(v * 0.017, 0, v * 0.047);
    } else {
      const coast =
        isLand(lon + 2, lat) ||
        isLand(lon - 2, lat) ||
        isLand(lon, lat + 2) ||
        isLand(lon, lat - 2);
      color.set(coast ? "#4de6de" : "#128bd5").offsetHSL(v * 0.013, 0, v * 0.039);
      height += v * 0.006;
    }
    p.multiplyScalar(height);
    vertices.setXYZ(i, p.x, p.y, p.z);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new T.Mesh(
    geometry,
    new T.MeshPhongMaterial({
      vertexColors: true,
      shininess: 25,
      specular: 0x184052,
      flatShading: true,
    }),
  );
}

export function makeEarth(scene: T.Scene, reduced: boolean) {
  const background = sky(
    scene,
    `
    vec3 color=mix(vec3(.026,.049,.15),vec3(.13,.17,.36),1.-y);
    color+=vec3(.07,.22,.3)*exp(-4.*abs(length(p)-.29));
    color+=vec3(.12,.04,.2)*exp(-3.*length(p-vec2(.43,.34)));
    vec2 cell=p*65.;
    float point=fract(sin(dot(floor(cell),vec2(13.7,72.95)))*4137.);
    vec2 q=fract(cell)-.5;
    float star=1.-smoothstep(.0,.1,length(q));
    star+=step(.991,point)*max(0.,1.-min(abs(q.x)*4.+abs(q.y),abs(q.y)*4.+abs(q.x))*3.);
    color+=step(.943,point)*star*(.65+.3*sin(time*1.3+point*341.));
  `,
  );
  const planet = new T.Group();
  planet.rotation.order = "XYZ";
  scene.add(planet);
  const surface = globe();
  planet.add(surface);
  const glow = new T.Mesh(
    new T.SphereGeometry(3.225, 64, 48),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.BackSide,
      blending: T.AdditiveBlending,
      vertexShader: `varying float edge;
      void main(){edge=abs((normalMatrix*normal).z);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying float edge;
      void main(){gl_FragColor=vec4(.17,.77,1.,smoothstep(.0,.35,edge)*.62);}`,
    }),
  );
  planet.add(glow);
  const sun = new T.DirectionalLight(0xfff0cd, 2.05);
  sun.position.set(-5, 7, 5);
  const rim = new T.DirectionalLight(0x77d6ff, 2);
  rim.position.set(4, 2, -4);
  scene.add(sun, rim, new T.HemisphereLight(0xfffaff, 0xa2bfff, 1.6));

  // Instancing keeps the forests, mountains and ocean glints to three draw calls.
  let seed = 149;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const positions = sites.map((s) => siteFrame(s.lon, s.lat).position);
  const tree = forest(),
    rock = peaks();
  const trees = new T.InstancedMesh(tree.geometry, tree.material, 240);
  const mountains = new T.InstancedMesh(rock.geometry, rock.material, 50);
  const waves = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial({ color: 0xb6fffb, transparent: true, opacity: 0.55 }),
    180,
  );
  planet.add(trees, mountains, waves);
  trees.count = mountains.count = waves.count = 0;
  for (let i = 0; i < 1800; i++) {
    const lon = random() * 360 - 180,
      lat = Math.asin(random() * 2 - 1) / rad;
    const land = isLand(lon, lat);
    const frame = siteFrame(lon, lat, land ? 3.055 : 3.015);
    if (positions.some((p) => p.distanceToSquared(frame.position) < 0.87)) continue;
    let group;
    if (!land) {
      if (waves.count >= 180) continue;
      group = waves;
      frame.scale.set(0.03 + random() * 0.105, 0.011, 0.018);
    } else {
      const peak = Math.abs(lat) > 58 || random() < 0.14;
      if ((peak && mountains.count >= 50) || (!peak && trees.count >= 240)) continue;
      if (!peak && lat > 12 && lat < 32 && lon < 56 && lon > -18) continue;
      group = peak ? mountains : trees;
      frame.scale.setScalar(0.29 + random() * 0.45);
    }
    frame.updateMatrix();
    group.setMatrixAt(group.count++, frame.matrix);
  }
  const puff = cloud();
  const skies = Array.from({ length: 14 }, (_, i) => {
    const ring = siteFrame(i * 137.508, Math.asin((i + 0.5) / 7 - 1) / rad, 3.44);
    const c = puff.clone();
    c.scale.setScalar(0.45 + random() * 0.56);
    ring.add(c);
    return ring;
  });
  const wind = new T.Group();
  planet.add(wind);
  wind.add(...skies);
  const anchor = new T.Vector3();
  return {
    planet,
    surface,
    background,
    animate(time: number) {
      if (reduced) time = 0;
      wind.rotation.y = time * 0.032;
      background.time.value = time;
      waves.material.opacity = 0.42 + 0.2 * Math.sin(time * 2);
      skies.forEach((group, i) => {
        anchor.copy(group.position).applyQuaternion(wind.quaternion);
        let nearest = Infinity;
        for (const p of positions) nearest = Math.min(nearest, anchor.distanceToSquared(p));
        group.scale.setScalar(T.MathUtils.smoothstep(nearest, 0.8, 1.8));
        group.children[0].position.y = Math.sin(time + i) * 0.04;
      });
    },
  };
}
