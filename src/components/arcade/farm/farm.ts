import * as T from "three";
import { sparks, type GameScene, type World } from "../scene";
import { makeEarth, rad } from "./earth";
import { makeFields } from "./field";
import {
  newGarden,
  readGarden,
  saveKey,
  sites,
  tend,
  weather,
  yieldAt,
  type FarmAction,
} from "./garden";

export function farm({ scene, update, tone, reduced }: World): GameScene {
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 50);
  camera.position.z = 12;
  const earth = makeEarth(scene, reduced);
  const fields = makeFields(earth.planet, reduced);
  const fx = sparks(earth.planet);
  let garden = readGarden() ?? newGarden(Date.now());
  let saved = true;
  function save() {
    try {
      localStorage.setItem(saveKey, JSON.stringify(garden));
    } catch {
      saved = false;
    }
  }
  save();

  let index = 0,
    zoomed = false,
    aspect = 1,
    close = 0;
  let yaw = -38 * rad,
    pitch = -0.14;
  let toYaw = yaw,
    toPitch = pitch,
    idle = 0;
  const picker = new T.Raycaster(),
    point = new T.Vector2(),
    start = new T.Vector2();
  const targets = fields.map((field) => field.target);
  let dragging = false,
    originYaw = 0,
    originPitch = 0;
  let refresh = 0;
  function report(now: number) {
    const { growth, rain, weatherSeconds } = weather(garden.epoch, now);
    const plot = garden.plots[index];
    const ready = garden.plots.filter((p) => yieldAt(p, growth).harvests).length;
    update({
      score: garden.coins,
      farm: {
        index,
        zoomed,
        saved,
        rain,
        weatherSeconds,
        crop: plot?.crop ?? null,
        locked: !plot,
        ready,
        ...yieldAt(plot, growth),
      },
    });
  }
  function focus() {
    const angle = -sites[index].lon * rad - yaw;
    toYaw = yaw + Math.atan2(Math.sin(angle), Math.cos(angle));
    toPitch = sites[index].lat * rad - (zoomed ? 0.93 : 0.27);
    idle = 0;
  }
  function action(command: FarmAction) {
    const now = Date.now();
    if (command === "previous" || command === "next") {
      index = (index + (command === "next" ? 1 : -1) + fields.length) % fields.length;
    } else if (command === "zoom") {
      zoomed = !zoomed;
    } else if (command !== "focus") {
      const current = saved ? (readGarden() ?? garden) : garden;
      const next = tend(current, index, command, weather(current.epoch, now).growth);
      if (next !== current) {
        garden = next;
        save();
        fx.burst(fields[index].root.position, "#ffda5e", reduced ? 5 : 40, 0.32);
        tone(440, 0.55, 880);
      } else garden = current;
    }
    focus();
    report(now);
  }
  report(Date.now());
  return {
    camera,
    action,
    resize(value) {
      aspect = value;
      earth.background.aspect.value = value;
    },
    tick(dt, time) {
      const now = Date.now();
      if ((refresh -= dt) <= 0) {
        if (saved) garden = readGarden() ?? garden;
        refresh = 0.5;
        report(now);
      }
      const { growth, rain } = weather(garden.epoch, now);
      if (!zoomed && !dragging && !reduced && (idle += dt) > 12) toYaw += dt * 0.052;
      const speed = reduced ? 1000 : dragging ? 23 : 5.8;
      yaw = T.MathUtils.damp(yaw, toYaw, speed, dt);
      pitch = T.MathUtils.damp(pitch, toPitch, speed, dt);
      close = T.MathUtils.damp(close, zoomed ? 1 : 0, speed, dt);
      earth.planet.rotation.set(pitch, yaw, 0, "XYZ");
      const span = T.MathUtils.lerp(4.26, 1.12, close) / Math.min(1, aspect);
      camera.position.y = close * 2.78;
      camera.top = span;
      camera.bottom = -span;
      camera.right = span * aspect;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      earth.animate(time);
      fields.forEach((field, i) => {
        // Keep distant fields and their showers out of the close-up.
        const scale = i === index ? 1 : 1 - T.MathUtils.smoothstep(close, 0.4, 0.92);
        field.root.visible = scale > 0;
        field.root.scale.setScalar(scale);
        if (field.root.visible) field.animate(garden, i === index, growth, rain, dt, time);
      });
      fx.step(dt);
    },
    tap(x, y, move) {
      idle = 0;
      if (!move) {
        start.set(x, y);
        originYaw = yaw;
        originPitch = pitch;
        dragging = false;
        return;
      }
      if (Math.hypot(x - start.x, y - start.y) < 0.025 && !dragging) return;
      dragging = true;
      if (zoomed) {
        zoomed = false;
        report(Date.now());
      }
      toYaw = originYaw + (x - start.x) * Math.max(1, aspect) * 1.5;
      toPitch = T.MathUtils.clamp(
        originPitch - ((y - start.y) * 1.5) / Math.min(1, aspect),
        -Math.PI / 2,
        Math.PI / 2,
      );
    },
    release(x, y) {
      if (dragging) {
        dragging = false;
        return;
      }
      picker.setFromCamera(point.set(x, y), camera);
      const visible = targets.filter((_, i) => fields[i].root.visible);
      const hit = picker.intersectObjects([...visible, earth.surface], false)[0];
      const selected = targets.findIndex((mesh) => mesh === hit?.object);
      if (selected >= 0) {
        index = selected;
        zoomed = true;
        action("focus");
      } else if (zoomed) action("zoom");
    },
    key(code) {
      if (code === "ArrowLeft" || code === "KeyA") action("previous");
      if (code === "ArrowRight" || code === "KeyD") action("next");
      if (code === "Space") action("zoom");
    },
  };
}
