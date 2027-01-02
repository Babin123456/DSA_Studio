import * as T from "three";
import { sky, sparks, type World, type GameScene } from "./scene";

export function rush(world: World): GameScene {
  const { scene, update, tone } = world;
  const camera = new T.PerspectiveCamera(56, 1, 0.1, 160);
  camera.rotation.x = -0.17;
  const background = sky(
    scene,
    `
    vec3 color=mix(vec3(.99,.28,.56),vec3(.065,.04,.24),smoothstep(.62,1.02,y));
    vec2 center=p-vec2(0.,.225);
    float sun=length(center);
    color+=vec3(.38,.17,.07)*exp(-7.*sun);
    float stripes=smoothstep(.2,.23,fract(y*68.))+step(.22,p.y);
    color=mix(color,mix(vec3(1.,.22,.36),vec3(1.,1.,.57),smoothstep(.62,.86,y)),
      (1.-smoothstep(.131,.133,sun))*min(1.,stripes));
    vec2 cell=floor(p*115.);
    float rnd=fract(sin(dot(cell,vec2(13.1,78.2)))*43758.);
    color+=step(.982,rnd)*(1.-smoothstep(.0,.14,length(fract(p*115.)-.5)))*smoothstep(.8,1.,y);
  `,
  );
  scene.fog = new T.FogExp2(0xcb509a, 0.018);
  scene.add(new T.HemisphereLight(0xd1c4ff, 0xd72aff, 1.8));
  const light = new T.DirectionalLight(0xe5ffff, 2.6);
  light.position.set(-4, 7, 4);
  scene.add(light);
  const cube = new T.BoxGeometry();
  const materials = new Map<string, T.MeshBasicMaterial>();
  function box(
    parent: T.Object3D,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    if (!materials.has(color)) materials.set(color, new T.MeshBasicMaterial({ color }));
    const mesh = new T.Mesh(cube, materials.get(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const cyan = "#52fbff",
    pink = "#ff247c";
  box(scene, "#140f36", 0, -0.07, -40, 160, 0.1, 112);
  const streets = new T.GridHelper(112, 56, 0x995aff, 0x6637bd);
  streets.position.set(0, 0, -38);
  scene.add(streets);
  // Repeat the same stretch of skyline so wrapping the city never jumps.
  const skyline = Array.from({ length: 24 }, (_, i) => ({
    x: (i % 2 ? 1 : -1) * (6.4 + Math.random() * 19),
    h: 2 + Math.random() * 12,
  }));
  const count = skyline.length * 6;
  const buildings = new T.InstancedMesh(cube, new T.MeshBasicMaterial(), count * 2);
  const transform = new T.Matrix4();
  const shade = new T.Color();
  for (let i = 0; i < count; i++) {
    const { x, h } = skyline[i % skyline.length];
    const z = 17 - i;
    buildings.setMatrixAt(i, transform.makeScale(2, h, 2).setPosition(x, h / 2, z));
    buildings.setColorAt(i, shade.set(i % 3 ? "#211649" : "#372065"));
    buildings.setMatrixAt(
      i + count,
      transform.makeScale(0.085, h, 0.085).setPosition(x - Math.sign(x), h / 2, z + 1),
    );
    buildings.setColorAt(i + count, shade.set(i % 3 ? "#894bef" : pink));
  }
  scene.add(buildings);
  for (const side of [-1, 1]) {
    box(scene, cyan, side * 3.15, 0.025, -40, 0.07, 0.05, 110);
    box(scene, pink, side * 3.38, 0.05, -40, 0.15, 0.1, 110);
    box(scene, "#9e77ff", side * 1.04, 0.012, -40, 0.03, 0.025, 110);
  }
  const ship = new T.Group();
  scene.add(ship);
  const hull = new T.Mesh(
    new T.ConeGeometry(0.64, 2.15, 5),
    new T.MeshStandardMaterial({ color: 0xb6dfff, flatShading: true }),
  );
  hull.rotation.x = -Math.PI / 2;
  hull.scale.z = 0.51;
  ship.add(hull);
  const cockpit = new T.Mesh(
    new T.OctahedronGeometry(0.39),
    new T.MeshStandardMaterial({ color: 0x352369 }),
  );
  cockpit.position.y = 0.22;
  cockpit.scale.set(0.75, 0.7, 1.65);
  ship.add(cockpit);
  const jets: T.Mesh[] = [];
  for (const side of [-1, 1]) {
    const wing = box(ship, "#9f84ff", side * 0.55, 0, 0.29, 0.32, 0.12, 1.36);
    wing.rotation.y = side * 0.49;
    box(ship, cyan, side * 0.69, 0.08, 0.6, 0.18, 0.17, 0.71);
    box(ship, "#fffaff", side * 0.69, 0.08, 0.98, 0.13, 0.12, 0.12);
    const jet = new T.Mesh(
      new T.ConeGeometry(0.115, 1.65, 10),
      new T.MeshBasicMaterial({ color: cyan, transparent: true, opacity: 0.82 }),
    );
    jet.position.set(side * 0.69, 0.08, 1.79);
    jet.rotation.x = Math.PI / 2;
    ship.add(jet);
    jets.push(jet);
  }
  box(ship, pink, 0, 0.02, 1.09, 0.72, 0.085, 0.05);
  const shadow = new T.Mesh(
    new T.CircleGeometry(1, 24),
    new T.MeshBasicMaterial({ color: 0x080616, transparent: true, opacity: 0.7 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.021;
  scene.add(shadow);
  const fx = sparks(scene);
  const gemGeometry = new T.OctahedronGeometry(0.49);
  const haloGeometry = new T.TorusGeometry(0.64, 0.055, 8, 24);
  const spikeGeometry = new T.ConeGeometry(0.16, 0.36, 4);
  const spikeMaterial = new T.MeshBasicMaterial({ color: "#ffe3ee" });
  const gold = new T.MeshStandardMaterial({
    color: 0xffd528,
    emissive: 0xe5770b,
    flatShading: true,
  });
  const haloMaterial = new T.MeshBasicMaterial({
    color: "#fff4b3",
    transparent: true,
    opacity: 0.9,
  });
  const PRACTICE_SEQUENCE: ReadonlyArray<readonly [number, number]> = [
    [-1, 0],
    [0, 1],
    [1, -1],
    [-1, 1],
    [0, -1],
    [1, 0],
  ];
  const rows = Array.from({ length: 6 }, (_, i) => {
    const group = new T.Group();
    const gate = new T.Group();
    group.add(gate);
    box(gate, "#96154d", 0, 0.69, 0, 1.68, 1.38, 0.45);
    for (const side of [-1, 1]) {
      box(gate, pink, 0.8 * side, 0.69, 0.25, 0.12, 1.42, 0.11);
      box(gate, pink, 0, 0.7 + side * 0.63, 0.25, 1.69, 0.13, 0.11);
      box(gate, "#fff1f7", 0, 0.67, 0.31, 0.91, 0.116, 0.04).rotation.z = side * 0.785;
    }
    for (const offset of [-0.52, 0, 0.52]) {
      const spike = new T.Mesh(spikeGeometry, spikeMaterial);
      spike.position.set(offset, 1.56, 0);
      gate.add(spike);
    }
    const crystal = new T.Group();
    const gem = new T.Mesh(gemGeometry, gold);
    gem.scale.y = 1.38;
    crystal.add(gem);
    const halo = new T.Mesh(haloGeometry, haloMaterial);
    halo.rotation.x = Math.PI / 4;
    crystal.add(halo);
    group.add(crystal);
    scene.add(group);
    group.position.z = -10 - i * 16;
    gate.position.x = ((i % 3) - 1) * 2.08;
    crystal.position.x = (((i + 1) % 3) - 1) * 2.08;
    return { group, gate, crystal, passed: false };
  });
  let lane = 0,
    score = 0,
    lives = 3,
    distance = 0,
    blink = 0,
    ended = false,
    practice = false,
    runTime = 0,
    practiceClears = 0,
    practiceHits = 0,
    practiceStep = 0;

  function emitStats() {
    if (practice) {
      update({
        score: 0,
        lives: 3,
        over: false,
        practice: true,
        practiceClears,
        practiceHits,
      });
      return;
    }
    update({ score, lives, over: ended });
  }

  function resetRun(nextPractice: boolean) {
    practice = nextPractice;
    lane = 0;
    ship.position.x = 0;
    ship.rotation.z = 0;
    shadow.position.x = 0;
    score = 0;
    lives = 3;
    distance = 0;
    blink = 0;
    ship.visible = true;
    ended = false;
    runTime = 0;
    practiceClears = 0;
    practiceHits = 0;
    practiceStep = 0;
    rows.forEach((row, i) => {
      row.group.position.z = -10 - i * 16;
      row.passed = false;
      row.gate.visible = true;
      row.crystal.visible = true;
      if (practice) {
        const [gateLane, crystalLane] = PRACTICE_SEQUENCE[i % PRACTICE_SEQUENCE.length];
        row.gate.position.x = gateLane * 2.08;
        row.crystal.position.x = crystalLane * 2.08;
        practiceStep = i + 1;
      } else {
        row.gate.position.x = ((i % 3) - 1) * 2.08;
        row.crystal.position.x = (((i + 1) % 3) - 1) * 2.08;
      }
    });
    if (practice) {
      emitStats();
    } else {
      update({ score, lives, over: ended });
    }
  }

  update({ score, lives });
  function steer(direction: number) {
    lane = T.MathUtils.clamp(lane + direction, -1, 1);
  }
  return {
    camera,
    setPractice(value: boolean) {
      resetRun(value);
    },
    resize(aspect) {
      camera.aspect = aspect;
      const scale = Math.max(1, 0.86 / aspect);
      camera.position.set(0, 3.65 * scale, 8 * scale);
      camera.updateProjectionMatrix();
      background.aspect.value = aspect;
    },
    tick(dt, time) {
      if (ended) return;
      runTime += dt;
      const speed = practice ? 6.2 : 9 + Math.min(15, runTime * 0.34);
      distance += dt * speed;
      streets.position.z = -38 + (distance % 2);
      buildings.position.z = distance % skyline.length;
      const offset = lane * 2.08 - ship.position.x;
      ship.position.x += world.reduced ? offset : offset * (1 - Math.exp(-dt * 15));
      const effectTime = world.reduced ? 0 : time;
      ship.position.y = 0.63 + 0.055 * Math.sin(effectTime * 5);
      ship.rotation.z = world.reduced ? 0 : -offset * 0.19;
      shadow.position.x = ship.position.x;
      blink = Math.max(0, blink - dt);
      ship.visible = world.reduced || Math.cos(blink * 20) > -0.4;
      jets.forEach((jet) => (jet.scale.y = 0.96 + 0.09 * Math.sin(effectTime * 27)));
      for (const row of rows) {
        const { group, gate, crystal } = row;
        group.position.z += speed * dt;
        crystal.rotation.y = effectTime * 2.4;
        crystal.position.y = 0.9 + 0.16 * Math.sin(effectTime * 3);
        if (!row.passed && group.position.z >= 0) {
          row.passed = true;
          if (Math.abs(ship.position.x - gate.position.x) < 1.14) {
            blink = 0.75;
            tone(190, 0.44, 52);
            if (!world.reduced) fx.burst(ship.position, pink, 30);
            gate.visible = false;
            if (practice) {
              practiceHits++;
            } else {
              lives--;
            }
          } else {
            if (practice) {
              practiceClears++;
            } else {
              score++;
            }
            if (Math.abs(ship.position.x - crystal.position.x) < 0.95) {
              if (!practice) score += 5;
              crystal.visible = false;
              tone(660, 0.4, 990);
              if (!world.reduced) fx.burst(ship.position, "#ffdf48", 26);
            }
          }
          ended = !practice && lives === 0;
          emitStats();
        }
        if (group.position.z > 20) {
          group.position.z -= rows.length * 16;
          row.passed = false;
          gate.visible = crystal.visible = true;
          if (practice) {
            const [gateLane, crystalLane] =
              PRACTICE_SEQUENCE[practiceStep % PRACTICE_SEQUENCE.length];
            gate.position.x = gateLane * 2.08;
            crystal.position.x = crystalLane * 2.08;
            practiceStep++;
          } else {
            const laneIndex = Math.floor(Math.random() * 3);
            gate.position.x = (laneIndex - 1) * 2.08;
            crystal.position.x = (((laneIndex + 1 + Math.floor(Math.random() * 2)) % 3) - 1) * 2.08;
          }
        }
      }
      fx.step(dt);
    },
    key(code) {
      if (code === "ArrowLeft" || code === "KeyA") steer(-1);
      if (code === "ArrowRight" || code === "KeyD") steer(1);
    },
    tap(x, _y, drag) {
      if (!drag) steer(x > 0 ? 1 : -1);
    },
  };
}
