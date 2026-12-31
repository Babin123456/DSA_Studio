import * as T from "three";
import { sky, sparks, type World, type GameScene } from "./scene";

const notes = [392, 440, 523, 587, 659, 784, 880, 1047];
const colors = ["#72f7ff", "#ffc7f5", "#dbadff", "#92ffdd", "#fff9ab"];

export function bloom({ scene, update, tone, reduced }: World): GameScene {
  const camera = new T.PerspectiveCamera(45, 1, 0.1, 80);
  camera.position.z = 12;
  const background = sky(
    scene,
    `
    float light=sin(p.x*6.+y*1.8+time*.4)*.08+sin(17.*p.x+time*.3+y*4.)*.035;
    vec3 color=mix(vec3(.065,.036,.22),vec3(.025,.35,.59),y+light);
    color+=vec3(.08,.55,.46)*smoothstep(.35,1.1,y+light)*(.7+.3*cos(4.*p.x));
    color+=vec3(.27,.04,.33)*exp(-4.*length(p-vec2(.5,-.18)));
  `,
  );
  const stars = new T.BufferGeometry();
  const dots = Array.from({ length: 900 }, () => Math.random() * 40 - 20);
  stars.setAttribute("position", new T.Float32BufferAttribute(dots, 3));
  const dust = new T.Points(
    stars,
    new T.PointsMaterial({ size: 0.04, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  dust.position.z = -15;
  scene.add(dust);
  const fx = sparks(scene);
  const ring = new T.RingGeometry(0.97, 1, 64);
  const ripples = Array.from({ length: 8 }, () => {
    const mesh = new T.Mesh(
      ring,
      new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  const sphere = new T.SphereGeometry(1, 40, 28);
  const bubbles = Array.from({ length: 24 }, (_, i) => {
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { phase: { value: i }, tint: { value: new T.Color(colors[i % colors.length]) } },
      vertexShader: `
        varying vec3 n,view;
        void main(){
          vec4 pos=modelViewMatrix*vec4(position,1.);
          n=normalMatrix*normal; view=-pos.xyz;
          gl_Position=projectionMatrix*pos;
        }`,
      fragmentShader: `
        varying vec3 n,view;
        uniform float phase;
        uniform vec3 tint;
        void main(){
          vec3 normal=normalize(n);
          float rim=1.-max(0.,dot(normal,normalize(view)));
          float film=phase+normal.y*3.+sin(normal.x*3.+phase)*.7+rim*6.;
          vec3 hue=.57+.43*cos(film+vec3(0.,2.,4.));
          vec3 c=mix(hue,tint,.22)+.36*rim;
          float glint=pow(max(0.,dot(normal,normalize(vec3(-.45,.63,.66)))),65.);
          float shine=pow(max(0.,dot(normal,normalize(vec3(-.08,.72,.7)))),180.);
          float arc=smoothstep(.28,.9,normal.y)*exp(-100.*pow(abs(rim-.42),2.));
          float bottom=smoothstep(.35,.9,-normal.y)*exp(-65.*pow(abs(rim-.54),2.));
          float reflection=glint+shine+arc*.65+bottom*.6;
          gl_FragColor=vec4(c+reflection,.13+rim*.9+reflection);
        }`,
    });
    const mesh = new T.Mesh(sphere, material);
    scene.add(mesh);
    return {
      mesh,
      u: (i * 0.618 + 0.09) % 1,
      v: (i + 0.4) / 24,
      depth: 9 + Math.random() * 6,
      size: 0.31 + Math.random() * 0.49,
      wait: 0,
      speed: 0.028 + Math.random() * 0.038,
      color: colors[i % colors.length],
    };
  });
  let count = 0;
  let motionTime = 0;
  let skyTime = 0;
  const picker = new T.Raycaster();
  const point = new T.Vector2();
  function pop(bubble: (typeof bubbles)[number]) {
    count++;
    update({ score: count });
    const frequency = notes[count % notes.length];
    tone(frequency * 0.65, 0.38, frequency);
    fx.burst(bubble.mesh.position, bubble.color, reduced ? 5 : 25, bubble.mesh.scale.x * 0.75);
    if (!reduced) {
      const ripple = ripples[count % ripples.length];
      ripple.position.copy(bubble.mesh.position);
      ripple.scale.setScalar(bubble.mesh.scale.x);
      ripple.material.color.set(bubble.color);
      ripple.material.opacity = 0.65;
      ripple.visible = true;
    }
    bubble.mesh.visible = false;
    bubble.wait = 0.5;
    bubble.v = -0.1;
    bubble.u = Math.random();
  }
  return {
    camera,
    setCalm(value) {
      reduced = value;
      if (reduced) ripples.forEach((ring) => (ring.visible = false));
    },
    resize(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    tick(dt) {
      // Integrate motion so toggling calm mode never jumps the bubbles forward.
      motionTime += dt * (reduced ? 0.2 : 1);
      if (!reduced) skyTime += dt;
      background.aspect.value = camera.aspect;
      background.time.value = skyTime;
      dust.rotation.z = skyTime * 0.012;
      fx.step(dt);
      for (const ripple of ripples) {
        if (!ripple.visible) continue;
        ripple.material.opacity -= dt * 1.6;
        ripple.scale.addScalar(dt * 1.5);
        ripple.visible = ripple.material.opacity > 0;
      }
      bubbles.forEach((b, i) => {
        b.wait = Math.max(0, b.wait - dt);
        if (b.wait > 0) return;
        b.mesh.visible = true;
        const t = motionTime;
        b.v += dt * b.speed * (reduced ? 0.3 : 1);
        if (b.v > 1.1) b.v = -0.1;
        const h = b.depth * 0.8284,
          w = h * camera.aspect;
        const size = b.size * Math.min(1, Math.sqrt(camera.aspect) * 1.12);
        b.mesh.position.set(
          (b.u - 0.5) * (w - size * 2) + Math.sin(i + t * 0.55) * size * 0.65,
          (b.v - 0.5) * h,
          12 - b.depth,
        );
        b.mesh.scale.setScalar(size);
        b.mesh.scale.y *= 1 + 0.025 * Math.sin(t * 3 + i);
        b.mesh.material.uniforms.phase.value = i + t * 0.5;
      });
    },
    tap(x, y) {
      picker.setFromCamera(point.set(x, y), camera);
      const hit = picker.intersectObjects(
        bubbles.filter((b) => b.mesh.visible).map((b) => b.mesh),
        false,
      )[0];
      const bubble = bubbles.find((b) => b.mesh === hit?.object);
      if (bubble) pop(bubble);
    },
    key(code) {
      if (code !== "Space") return;
      const middle = bubbles
        .filter((b) => b.mesh.visible && b.v > 0.04 && b.v < 0.96)
        .sort((a, b) => Math.abs(a.v - 0.5) - Math.abs(b.v - 0.5))[0];
      if (middle) pop(middle);
    },
  };
}
