import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { sky, sparks, type GameScene, type World } from "./scene";

export function stack(world: World): GameScene {
  const { scene, update, tone } = world;
  const camera = new T.OrthographicCamera(-6, 6, 6, -6, 0.1, 150);
  camera.position.set(12, 10, 12);
  camera.lookAt(0, 0, 0);
  scene.add(camera);
  const background = sky(
    scene,
    `
    vec3 color=mix(vec3(1.,.62,.56),vec3(1.,.85,.68),smoothstep(0.,.45,y));
    color=mix(color,vec3(.5,.55,.95),smoothstep(.42,1.,y));
    float sun=length(p-vec2(-min(.28,aspect*.29),.21));
    color+=vec3(.24,.21,.04)*exp(-7.*sun);
    color=mix(color,vec3(1.,.995,.88),1.-smoothstep(.079,.081,sun));
    for(int i=0;i<3;i++){
      float k=float(i);
      float mountain=.34-.09*k+.055*sin(p.x*(6.+k)+k)+.022*cos(p.x*15.+k);
      color=mix(color,vec3(.8,.53,.75)-k*.055,(.67-.3*smoothstep(0.,.35,mountain-y))*(1.-smoothstep(mountain,mountain+.003,y)));
    }
  `,
  );
  scene.add(new T.HemisphereLight(0xfffcfa, 0xffc1e9, 1.8));
  const light = new T.DirectionalLight(0xffefdb, 2.15);
  light.position.set(-5, 8, 3);
  scene.add(light);
  const puff = new T.SphereGeometry(1, 16, 12);
  const white = new T.MeshLambertMaterial({ color: 0xfff7ed });
  const clouds = Array.from({ length: 10 }, (_, i) => {
    const group = new T.Group();
    camera.add(group);
    for (let j = -2; j <= 2; j++) {
      const mesh = new T.Mesh(puff, white);
      mesh.position.set(j * 0.57, 0, 0);
      mesh.scale.set(0.76, 0.72 - Math.abs(j) * 0.23, 0.63);
      group.add(mesh);
    }
    group.position.set(
      (((i * 7) % 10) - 4.5) * 3,
      i % 2 === 0 ? -2 - i * 0.47 : 1.1 + i * 0.37,
      -45,
    );
    group.scale.setScalar(0.52 + (i % 3) * 0.35);
    return group;
  });
  const fx = sparks(scene);
  const geometry = new RoundedBoxGeometry(1, 1, 1, 2, 0.045);
  function tile() {
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ roughness: 0.48 }));
    scene.add(mesh);
    return mesh;
  }
  const height = 0.62;
  const floors = Array.from({ length: 26 }, (_, i) => {
    const mesh = tile();
    mesh.position.y = (i - 25) * height;
    mesh.scale.set(3.6, height, 3.6);
    mesh.material.color.setHSL((i * 0.032 + 0.38) % 1, 0.72, 0.57, T.SRGBColorSpace);
    return mesh;
  });
  const falling = Array.from({ length: 5 }, () => {
    const mesh = tile();
    mesh.visible = false;
    return { mesh, velocity: 0, spin: 0 };
  });
  let top = floors[25],
    moving = tile(),
    score = 0,
    phase = 0,
    ended = false;
  let axis: "x" | "z" = "x";
  const focus = new T.Vector3();
  function prepare() {
    axis = score % 2 === 0 ? "x" : "z";
    moving.scale.copy(top.scale);
    moving.position.copy(top.position);
    moving.position.y += height;
    moving.position[axis] += 3.95;
    moving.material.color.setHSL(((score + 26) * 0.032 + 0.38) % 1, 0.72, 0.62, T.SRGBColorSpace);
    phase = 0;
  }
  prepare();
  function place() {
    if (ended) return;
    const offset = moving.position[axis] - top.position[axis];
    const overlap = top.scale[axis] - Math.abs(offset);
    const perfect = Math.abs(offset) < 0.19;
    if (overlap <= 0) {
      ended = true;
      update({ score, over: true });
      tone(245, 0.7, 90);
      return;
    }
    if (perfect) {
      moving.position[axis] = top.position[axis];
      if (!world.reduced) fx.burst(moving.position, "#fff4bb", 32, 1.7);
    } else {
      const piece = falling[score % falling.length];
      piece.mesh.visible = true;
      piece.mesh.rotation.set(0, 0, 0);
      piece.mesh.position.copy(moving.position);
      piece.mesh.scale.copy(moving.scale);
      piece.mesh.material.color.copy(moving.material.color);
      piece.mesh.scale[axis] = Math.abs(offset);
      piece.mesh.position[axis] += (Math.sign(offset) * overlap) / 2;
      piece.velocity = 0;
      piece.spin = Math.sign(offset) * 2;
      moving.scale[axis] = overlap;
      moving.position[axis] -= offset / 2;
    }
    score++;
    update({ score, perfect });
    tone(330 * 2 ** ((score % 12) / 12), 0.43, perfect ? 990 : 440);
    top = moving;
    floors.push(top);
    moving = floors.shift()!;
    prepare();
  }
  return {
    camera,
    resize(aspect) {
      const span = Math.max(5.8, 5.7 / aspect);
      camera.top = span;
      camera.bottom = -span;
      camera.left = -span * aspect;
      camera.right = span * aspect;
      camera.updateProjectionMatrix();
      background.aspect.value = aspect;
    },
    tick(dt, time) {
      if (!ended) {
        phase += dt * (1.24 + Math.min(1.22, score * 0.046));
        moving.position[axis] = top.position[axis] + Math.cos(phase) * 3.95;
      }
      focus.lerp(top.position, world.reduced ? 1 : 1 - Math.exp(-dt * 7));
      camera.position.set(12 + focus.x, 10 + focus.y, 12 + focus.z);
      for (const piece of falling) {
        if (world.reduced) piece.mesh.visible = false;
        if (!piece.mesh.visible) continue;
        piece.velocity -= 23 * dt;
        piece.mesh.position.y += piece.velocity * dt;
        piece.mesh.rotation.z -= piece.spin * dt;
        piece.mesh.rotation.x += piece.spin * 0.7 * dt;
        if (piece.mesh.position.y < focus.y - 20) piece.mesh.visible = false;
      }
      if (!world.reduced)
        clouds.forEach((group, i) => {
          group.position.x = ((((i * 7) % 10) * 3 + time * (0.15 + 0.02 * i)) % 30) - 15;
        });
      fx.step(dt);
    },
    tap(_x, _y, drag) {
      if (!drag) place();
    },
    key(code) {
      if (code === "Space") place();
    },
  };
}
