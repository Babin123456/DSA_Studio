import * as T from "three";
import type { Stats } from "./catalog";
import type { FarmAction } from "./farm/garden";

export interface World {
  scene: T.Scene;
  update: (stats: Stats) => void;
  tone: (frequency: number, duration?: number, end?: number) => void;
  reduced: boolean;
}

export interface GameScene {
  setCalm?: (value: boolean) => void;
  setPractice?: (value: boolean) => void;
  shadows?: boolean;
  dispose?: () => void;
  release?: (x: number, y: number) => void;
  action?: (command: FarmAction) => void;
  camera: T.Camera;
  resize: (aspect: number) => void;
  tick: (dt: number, time: number) => void;
  tap: (x: number, y: number, drag: boolean) => void;
  key: (code: string) => void;
}

// A full-screen triangle pair behind the scene. Shader colors are specified in display space.
export function sky(scene: T.Scene, fragment: string) {
  const uniforms = { aspect: { value: 1 }, time: { value: 0 } };
  const backdrop = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv;
      void main(){vUv=uv; gl_Position=vec4(position.xy,1.,1.);}`,
      fragmentShader: `varying vec2 vUv;
      uniform float aspect, time;
      void main(){
        vec2 p=(vUv-.5)*vec2(aspect,1.);
        float y=vUv.y;
        ${fragment}
        gl_FragColor=vec4(color,1.);
      }`,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -100;
  scene.add(backdrop);
  return uniforms;
}

export function sparks(scene: T.Object3D) {
  const capacity = 160;
  const mesh = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial(),
    capacity,
  );
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const particles = Array.from({ length: capacity }, () => ({
    position: new T.Vector3(),
    velocity: new T.Vector3(),
    color: new T.Color(),
    life: 0,
  }));
  const matrix = new T.Matrix4();
  let next = 0;
  function burst(origin: T.Vector3, color: T.ColorRepresentation, count = 20, radius = 0) {
    for (let i = 0; i < count; i++) {
      const particle = particles[next++ % capacity];
      particle.velocity.randomDirection();
      particle.position.copy(origin).addScaledVector(particle.velocity, radius);
      particle.velocity.multiplyScalar(1.5 + Math.random() * 3);
      particle.life = 0.35 + Math.random() * 0.5;
      particle.color.set(i % 3 === 0 ? "white" : color);
    }
  }
  function step(dt: number) {
    let n = 0;
    for (const part of particles) {
      if (part.life <= 0) continue;
      part.life -= dt;
      part.position.addScaledVector(part.velocity, dt);
      part.velocity.y -= dt * 5;
      const size = Math.max(0, part.life) * 0.09;
      mesh.setMatrixAt(n, matrix.makeScale(size, size * 1.6, size).setPosition(part.position));
      mesh.setColorAt(n++, part.color);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  return { burst, step };
}
