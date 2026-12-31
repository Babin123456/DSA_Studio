import * as T from "three";
import { Model } from "./models";
import { landscape } from "./landscape";
import { farmland } from "./field";
import { route, type Garden } from "./garden";

function district(root: T.Group) {
  // A single repeating facade for the towers. World-space coordinates keep
  // windows the same size across buildings of different heights.
  const block = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const glass = new T.MeshStandardMaterial({ roughness: 0.38 });
  const darkness = { value: 0 };
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.darkness = darkness;
    shader.vertexShader =
      "varying vec3 building; varying float wall;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
     #include <begin_vertex>
     building=(instanceMatrix*vec4(position,1.)).xyz;
     wall=1.-abs(normal.y);
   `,
      );
    shader.fragmentShader =
      "varying vec3 building; varying float wall; uniform float darkness;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
    #include <color_fragment>
    vec2 grid=vec2((building.x+building.z)*8.,building.y*5.);
    vec2 cell=fract(grid);
    float id=fract(sin(dot(floor(grid),vec2(53.4,9.36)))*782.3);
    vec3 windowColor=mix(vec3(.028,.085,.13),vec3(.22,.42,.55),id*.5+.2);
    if(id>.91)windowColor=vec3(.91,.72,.42);
    float band=step(.23,cell.y)*step(.07,cell.x);
    diffuseColor.rgb=mix(diffuseColor.rgb,windowColor,band*wall);
    vec3 lamp=mix(vec3(1.,.54,.22),vec3(.37,.78,1.),step(.86,id));
    totalEmissiveRadiance+=lamp*step(.61,id)*band*wall*darkness;
   `,
      );
  };
  const buildings = new T.InstancedMesh(block, glass, 160);
  const roofs = new T.InstancedMesh(block, new T.MeshLambertMaterial({ color: "#bdc1bf" }), 160);
  const trees = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial({ flatShading: true }),
    520,
  );
  root.add(buildings, roofs, trees);
  const matrix = new T.Matrix4(),
    color = new T.Color();
  let region = -1,
    upgrade = false;
  return (index: number, high: boolean, night: number) => {
    darkness.value = night;
    if (index === region && high === upgrade) return;
    region = index;
    upgrade = high;
    let seed = 438 + index * 211;
    function random() {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    let count = 0;
    for (let row = 0; row < 3; row++)
      for (let col = -3; col <= 3; col++) {
        for (const dx of [-0.77, 0.77])
          for (const dz of [-0.64, 0.64]) {
            const x = col * 3.9 + dx,
              z = -1.82 - row * 3.42 + dz;
            const h =
              0.52 +
              random() * 1.35 +
              Math.exp(-((x + 1) ** 2 + (z + 4) ** 2) / 14) * random() * 4.1;
            const w = 0.86 + random() * 0.55;
            const d = 0.8 + random() * 0.39;
            const tint = ["#ffedd5", "#b8ccdc", "#aacddd", "#8e9a9f", "#c7b8a4"][
              Math.floor(random() * 5)
            ];
            const tower = row === 0 && Math.abs(x) < 2;
            if (tower && !high) continue;
            const height = tower ? h + 3 : h;
            buildings.setMatrixAt(count, matrix.makeScale(w, height, d).setPosition(x, 0.255, z));
            buildings.setColorAt(count, color.set(tint));
            roofs.setMatrixAt(
              count++,
              matrix.makeScale(w * 0.52, 0.15, d * 0.42).setPosition(x, 0.25 + height, z),
            );
          }
      }
    buildings.count = roofs.count = count;
    let k = 0;
    for (let i = 0; i < 520; i++) {
      let x = random() * 30 - 15,
        z = random() * 12 - 10;
      if (i < 125) {
        x = (random() - 0.5) * 26;
        z = i % 2 ? 0.58 : 3.13;
      }
      if (
        Math.abs(x - 7.8) < 0.73 ||
        (Math.abs(x + 3.2) < 1.42 && z > 0) ||
        (z > 0 && x > 2.15 && x < 5.9)
      )
        continue;
      if (
        z < 0 &&
        (Math.abs(Math.sin((Math.PI * z) / 3.42)) < 0.33 || Math.cos((Math.PI * x) / 1.95) < -0.8)
      )
        continue;
      const r = 0.09 + random() * 0.16;
      trees.setMatrixAt(
        k,
        matrix.makeScale(r, r * (1.1 + random()), r).setPosition(x, 0.28 + r, z),
      );
      trees.setColorAt(
        k++,
        color.setHSL(0.2 + random() * 0.12, 0.45 + random() * 0.2, 0.16 + random() * 0.23),
      );
    }
    trees.count = k;
    for (const mesh of [buildings, roofs, trees]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
}

function waterfront(root: T.Group) {
  const m = new Model(),
    freight = new Model();
  m.box("#b8b8ab", 0, 0.134, 3.44, 29, 0.29, 0.52);
  m.box("#a1a7a3", 0, 0.22, -5, 27, 0.07, 10.9);
  const asphalt = "#474f59";
  for (let i = 0; i < 4; i++) {
    const z = -3.42 * i;
    m.box(asphalt, 0, 0.261, z, 32, 0.022, 0.69);
    for (let x = -16; x < 16; x += 0.54) m.box("#fff3ca", x, 0.277, z, 0.24, 0.006, 0.022);
  }
  for (let x = -13.65; x < 14; x += 3.9) m.box(asphalt, x, 0.259, -5.22, 0.65, 0.02, 11);
  for (let i = -1; i <= 1; i++) {
    m.box("#816447", -3.2 + i, 0.19, 3.65, 0.28, 0.24, 1.82);
    m.box("#b69971", -3.2 + i, 0.32, 3.7, 0.31, 0.04, 1.82);
  }
  // A cable-stayed crossing runs from the quay to the other bank.
  m.box("#969ea4", 7.8, 0.28, 10, 1.1, 0.23, 21);
  m.box(asphalt, 7.8, 0.401, 10, 1, 0.02, 21);
  for (let z = 0; z < 20; z += 0.56) m.box("#ffdf9a", 7.8, 0.42, z, 0.026, 0.012, 0.26);
  for (const z of [4, 13]) {
    m.box("#ebebe4", 7.8, 2.73, z, 1.3, 0.17, 0.2);
    for (const x of [7.23, 8.37]) {
      m.box("#eeeeeb", x, 1.45, z, 0.15, 3.55, 0.24);
      for (let i = -4; i <= 4; i++) {
        if (!i) continue;
        const cable = new T.Line(
          new T.BufferGeometry().setFromPoints([
            new T.Vector3(x, 3.09, z),
            new T.Vector3(x, 0.41, z + i * 0.9),
          ]),
          new T.LineBasicMaterial({ color: "#f7f9ed" }),
        );
        root.add(cable);
      }
    }
  }
  freight.box("#8b9699", -0.6, 0.15, 3.93, 2.55, 0.34, 1.42);
  for (let i = 0; i < 6; i++)
    freight.box(
      ["#207883", "#ff773f", "#235880"][i % 3],
      -1.37 + (i % 3) * 0.74,
      0.49,
      3.64 + Math.floor(i / 3) * 0.48,
      0.7,
      0.34,
      0.4,
    );
  for (const x of [-1.58, 0.31]) freight.box("#ed9c2b", x, 1, 4.38, 0.102, 1.55, 0.102);
  freight.box("#fec044", -0.63, 1.78, 4.38, 2.54, 0.14, 0.15);
  freight.box("#333e4d", -0.5, 1.48, 4.38, 0.026, 0.57, 0.02);
  const dock = freight.mesh();
  root.add(m.mesh(), dock);
  const rotors: T.Mesh[] = [];
  const power = new T.Group();
  root.add(power);
  for (let i = 0; i < 4; i++) {
    const x = -5.85 - i * 1.78;
    const blades = new Model(),
      tower = new Model();
    tower.box("#f5ffff", x, 1.37, 2, 0.102, 2.34, 0.102);
    tower.box("#eceeea", x, 2.5, 2, 0.21, 0.2, 0.34);
    for (let j = 0; j < 3; j++) {
      const a = (j * Math.PI * 2) / 3;
      blades.box("#fffffc", -0.51 * Math.sin(a), 0.51 * Math.cos(a), 0, 0.083, 1, 0.047, a);
    }
    blades.ball("#d3dee6", 0, 0, 0.04, 0.11);
    const rotor = blades.mesh();
    rotor.position.set(x, 2.5, 2.22);
    rotors.push(rotor);
    power.add(tower.mesh(), rotor);
  }
  return (level: number, t: number) => {
    dock.visible = level >= 2;
    power.visible = level >= 1;
    rotors.forEach((rotor, i) => (rotor.rotation.z = t * 1.78 + i));
  };
}

function traffic(root: T.Group) {
  const cars = Array.from({ length: 32 }, (_, i) => {
    const m = new Model(),
      paint = ["#f3bf48", "#fcfaf5", "#db5432", "#a1c2d8", "#374253"][i % 5];
    m.box(paint, 0, 0.073, 0, 0.34, 0.108, 0.166);
    m.box("#395673", 0, 0.15, 0, 0.195, 0.065, 0.145);
    m.box(paint, 0, 0.19, 0, 0.16, 0.018, 0.15);
    for (const z of [-0.06, 0.06]) m.box("#fff9c6", 0.17, 0.079, z, 0.01, 0.045, 0.047);
    const car = m.mesh();
    root.add(car);
    return car;
  });
  const boat = new Model();
  boat.box("#16476a", 0, 0.055, 0, 1.28, 0.16, 0.47);
  boat.box("#f1f5ed", 0, 0.18, 0, 1.21, 0.125, 0.48);
  boat.box("#21435a", 0.04, 0.3, 0, 0.84, 0.146, 0.39);
  boat.box("#fcfcf9", 0.04, 0.389, 0, 0.92, 0.05, 0.46);
  boat.box("#e97639", -0.28, 0.48, 0, 0.14, 0.145, 0.16);
  for (let x = -0.36; x < 0.49; x += 0.12) boat.box("#fcfcf9", x, 0.3, 0, 0.024, 0.145, 0.4);
  const ferry = boat.mesh();
  root.add(ferry);
  const wake = new Model();
  for (let i = 0; i < 90; i++) {
    const s = i / 90;
    wake.ball(
      "#b0edee",
      -0.51 - s * 2,
      0.022,
      (i % 2 ? 1 : -1) * (0.17 + s * 0.56 + Math.random() * 0.09),
      0.08,
      0.012,
      0.06 * (1 - s),
    );
  }
  const foam = wake.mesh();
  ferry.add(foam);
  return (t: number, progress: number) => {
    cars.forEach((car, i) => {
      const sign = i % 2 ? 1 : -1;
      if (i < 10) {
        car.position.set(7.8 + sign * 0.23, 0.41, 10 + sign * (((i * 4.07 + t * 1.85) % 20) - 10));
        car.rotation.y = (-sign * Math.PI) / 2;
      } else {
        car.position.set(
          sign * (((t * (1.6 + (i % 3) * 0.11) + i * 6.31) % 32) - 16),
          0.273,
          -(Math.floor(i / 8) - 1) * 3.42 + sign * 0.165,
        );
        car.rotation.y = sign === 1 ? 0 : Math.PI;
      }
    });
    const a = progress * 2 * Math.PI;
    ferry.position.set(
      -3.2 + 5.95 * Math.sin(a),
      0.016 + 0.015 * Math.sin(3 * t),
      5.15 + 2.65 * (1 - Math.cos(a)),
    );
    ferry.rotation.set(
      0.025 * Math.sin(t * 3),
      -Math.atan2(2.65 * Math.sin(a), 5.95 * Math.cos(a)),
      0.018 * Math.sin(t * 2),
    );
    foam.visible = progress > 0 && progress < 1;
  };
}

export function makeCity(scene: T.Scene) {
  const root = new T.Group();
  scene.add(root);
  const sun = new T.DirectionalLight("#fff0cf", 2.55);
  sun.position.set(-8, 12, 6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -15,
    right: 15,
    top: 15,
    bottom: -15,
    near: 0.5,
    far: 42,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.00035;
  const ambient = new T.HemisphereLight("#e2f3ff", "#d6c7aa", 1.68);
  const moonlight = new T.Color("#669aff");
  root.add(sun, ambient);
  const skyline = district(root),
    port = waterfront(root),
    move = traffic(root),
    grow = farmland(root);
  root.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  const environment = landscape(root);
  let rain = 0;
  return {
    root,
    dispose: () => sun.shadow.dispose(),
    animate(
      garden: Garden,
      index: number,
      now: number,
      growth: number,
      storm: boolean,
      t: number,
      dt: number,
      reduced: boolean,
      night: number,
    ) {
      const city = garden.cities[index];
      rain = T.MathUtils.damp(rain, storm ? 1 : 0, 2.3, dt);
      sun.color.set("#fff0cf").lerp(moonlight, night);
      ambient.color.set("#e2f3ff").lerp(moonlight, night);
      ambient.intensity = 1.68 - night * 1.33;
      sun.intensity = (2.65 - rain * 1.12) * (1 - 0.81 * night);
      environment(index, t, rain, reduced, night);
      skyline(index, city.level >= 3, night);
      port(city.level, t);
      grow(garden.plots[index], growth, t);
      move(t, route(city, now).progress);
    },
  };
}
