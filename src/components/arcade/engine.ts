import * as T from "three";
import { bloom } from "./bloom";
import { stack } from "./stack";
import { rush } from "./rush";
import type { Player, Stats } from "./catalog";
import type { GameScene, World } from "./scene";

export const scenes = { bloom, stack, rush };

export type FailureReason = "webgl-unavailable" | "context-lost";

const noopPlayer: Player = {
  action() {},
  pause() {},
  sound() {},
  setVolume() {},
  dispose() {},
};

export function start(
  canvas: HTMLCanvasElement,
  createScene: (world: World) => GameScene,
  update: (stats: Stats) => void,
  fail: (reason: FailureReason) => void,
): Player {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  } catch {
    gl = null;
  }
  if (!gl) {
    fail("webgl-unavailable");
    return noopPlayer;
  }
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false });
  const scene = new T.Scene();
  let audio: AudioContext | undefined;
  let enabled = false;
  function unlock() {
    if (!enabled || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  }
  function tone(frequency: number, duration = 0.4, end = frequency) {
    if (!audio || !enabled) return;
    const now = audio.currentTime;
    const wave = audio.createOscillator(),
      gain = audio.createGain();
    wave.frequency
      .setValueAtTime(frequency, now)
      .exponentialRampToValueAtTime(end, now + duration * 0.35);
    gain.gain
      .setValueAtTime(0, now)
      .linearRampToValueAtTime(0.075, now + 0.009)
      .exponentialRampToValueAtTime(0.0001, now + duration);
    wave.connect(gain).connect(audio.destination);
    wave.start(now);
    wave.stop(now + duration);
  }

  const game = createScene({ scene, update, tone, reduced });
  renderer.shadowMap.enabled = !!game.shadows;
  renderer.shadowMap.type = T.PCFShadowMap;
  let paused = false,
    frame = 0,
    last = 0,
    elapsed = 0;
  // Ease the pixel budget down on slower GPUs without resizing the canvas every frame.
  let quality = 1;
  let slowFrames = 0;
  function animate(now: number) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    if (quality > 0.65) {
      slowFrames = dt > 0.024 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 30) {
        quality = Math.max(0.65, quality * 0.8);
        slowFrames = 0;
        resize();
      }
    }
    last = now;
    elapsed += dt;
    game.tick(dt, elapsed);
    renderer.render(scene, game.camera);
    frame = requestAnimationFrame(animate);
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const scale = quality * Math.min(window.devicePixelRatio, 2, Math.sqrt(1_750_000 / (w * h)));
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
    game.resize(w / h);
    game.tick(0, elapsed);
    renderer.render(scene, game.camera);
  }
  function pointer(event: PointerEvent) {
    if (game.release && !event.isPrimary) return;
    const drag = event.type === "pointermove";
    if (paused || (drag && !canvas.hasPointerCapture(event.pointerId))) return;
    const rect = canvas.getBoundingClientRect();
    const x = (2 * (event.clientX - rect.left)) / rect.width - 1;
    const y = 1 - (2 * (event.clientY - rect.top)) / rect.height;
    if (event.type === "pointerup") {
      if (canvas.hasPointerCapture(event.pointerId)) game.release?.(x, y);
      return;
    }
    if (!drag) {
      if (event.button !== 0) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      unlock();
    }
    game.tap(x, y, drag);
  }
  function key(event: KeyboardEvent) {
    if (paused || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "Space"].includes(event.code)) return;
    event.preventDefault();
    event.stopPropagation();
    unlock();
    game.key(event.code);
  }
  let contextLost = false;
  function onContextLost(event: Event) {
    event.preventDefault();
    if (contextLost) return;
    contextLost = true;
    cancelAnimationFrame(frame);
    void audio?.suspend();
    fail("context-lost");
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener("keydown", key);
  canvas.addEventListener("pointerdown", pointer);
  canvas.addEventListener("pointermove", pointer);
  if (game.release) canvas.addEventListener("pointerup", pointer);
  canvas.addEventListener("webglcontextlost", onContextLost);
  resize();
  frame = requestAnimationFrame(animate);
  return {
    action(command) {
      if (paused || contextLost) return;
      unlock();
      game.action?.(command);
    },
    pause(value) {
      if (value === paused || contextLost) return;
      paused = value;
      if (paused) cancelAnimationFrame(frame);
      else {
        last = 0;
        frame = requestAnimationFrame(animate);
      }
    },
    sound(value) {
      enabled = value;
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("keydown", key);
      canvas.removeEventListener("pointerdown", pointer);
      canvas.removeEventListener("pointermove", pointer);
      canvas.removeEventListener("pointerup", pointer);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      void audio?.close();
      game.dispose?.();
      const resources = new Set<T.BufferGeometry | T.Material>();
      scene.traverse((obj) => {
        if (obj instanceof T.InstancedMesh) obj.dispose();
        if (!(obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Line)) return;
        resources.add(obj.geometry);
        for (const material of [obj.material].flat()) resources.add(material);
      });
      resources.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
