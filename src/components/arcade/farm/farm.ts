import * as T from "three";
import type { GameScene, World } from "../scene";
import { makeEarth, rad } from "./earth";
import { makeCity } from "./city";
import {
  initGarden,
  manage,
  newGarden,
  readGarden,
  route,
  saveKey,
  sites,
  tend,
  updateGarden,
  weather,
  yieldAt,
  type FarmAction,
  type FarmView,
} from "./garden";

export function farm({ scene, update, tone, reduced }: World): GameScene {
  const camera = new T.PerspectiveCamera(43, 1, 0.055, 110);
  const earth = makeEarth(scene, reduced);
  const nightFog = new T.Color("#152446");
  const city = makeCity(scene);
  const fog = new T.FogExp2("#c3dbe5", 0.025);
  const mist = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { fade: { value: 0 } },
      vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: "uniform float fade; void main(){gl_FragColor=vec4(.87,.95,1.,fade);}",
    }),
  );
  mist.frustumCulled = false;
  mist.renderOrder = 100;
  scene.add(mist);
  let garden = readGarden() ?? newGarden(Date.now());
  const storageEnabled = true;
  let saved = false;
  let disposed = false;
  let pending = Promise.resolve();
  pending = pending.then(() =>
    initGarden(garden, storageEnabled).then((result) => {
      if (disposed) return;
      garden = result.garden;
      saved = result.saved;
      report(Date.now());
    }),
  );
  function syncFromStorage(event: StorageEvent) {
    if (disposed || (event.key !== null && event.key !== saveKey)) return;
    if (!storageEnabled || !saved) return;
    const latest = readGarden();
    if (latest) {
      garden = latest;
      report(Date.now());
    }
  }
  window.addEventListener("storage", syncFromStorage);

  let index = 0,
    zoomed = false,
    night = false,
    darkness = 0,
    aspect = 1,
    close = 0;
  let tab: FarmView["tab"] = "city";
  let yaw = -37 * rad,
    pitch = 0.16,
    azimuth = 0.28,
    elevation = 0.375,
    detail = 0;
  let toYaw = yaw,
    toPitch = pitch,
    idle = 0,
    toAzimuth = azimuth,
    toElevation = elevation;
  const picker = new T.Raycaster(),
    point = new T.Vector2(),
    start = new T.Vector2(),
    look = new T.Vector3();
  let dragging = false,
    originYaw = 0,
    originPitch = 0,
    refresh = 0;
  function report(now: number) {
    const { growth, rain, weatherSeconds } = weather(garden.epoch, now);
    const plot = garden.plots[index];
    update({
      score: garden.coins,
      farm: {
        index,
        zoomed,
        night,
        saved,
        rain,
        weatherSeconds,
        tab,
        route: route(garden.cities[index], now),
        completed: garden.cities.reduce((n, c) => n + c.level, 0),
        earnings: garden.cities.map((c) => route(c, now).income),
        crop: plot?.crop ?? null,
        locked: !plot,
        ready: garden.plots.filter((p) => yieldAt(p, growth).harvests).length,
        ...yieldAt(plot, growth),
      },
    });
  }
  function focus() {
    const angle = -sites[index].lon * rad - yaw;
    toYaw = yaw + Math.atan2(Math.sin(angle), Math.cos(angle));
    toPitch = sites[index].lat * rad;
    toAzimuth = 0.28;
    toElevation = 0.375;
    idle = 0;
  }
  function action(command: FarmAction) {
    const now = Date.now();
    if (command === "previous" || command === "next") {
      index = (index + (command === "next" ? 1 : -1) + sites.length) % sites.length;
      focus();
    } else if (command === "lighting") {
      night = !night;
    } else if (command === "zoom") {
      zoomed = !zoomed;
      focus();
    } else if (command === "focus") focus();
    else if (command === "city" || command === "farm") {
      tab = command;
      focus();
    } else {
      const targetIndex = index;
      pending = pending.then(() => {
        if (disposed) return;
        return updateGarden(
          (current) =>
            command === "dispatch" || command === "collect" || command === "build"
              ? manage(current, targetIndex, command, now)
              : tend(current, targetIndex, command, weather(current.epoch, now).growth),
          garden,
          storageEnabled,
          !saved,
        ).then((result) => {
          if (disposed) return;
          garden = result.garden;
          saved = result.saved;
          if (result.changed) {
            if ((command === "dispatch" || command === "build") && index === targetIndex) {
              zoomed = true;
              focus();
            }
            tone(440, 0.55, 880);
          }
          report(Date.now());
        });
      });
      return;
    }
    report(now);
  }
  report(Date.now());
  return {
    camera,
    action,
    shadows: true,
    dispose() {
      disposed = true;
      window.removeEventListener("storage", syncFromStorage);
      earth.dispose();
      city.dispose();
    },
    resize(value) {
      aspect = camera.aspect = value;
      camera.updateProjectionMatrix();
    },
    tick(dt, time) {
      const now = Date.now();
      if ((refresh -= dt) <= 0) {
        if (storageEnabled && saved) garden = readGarden() ?? garden;
        refresh = 0.4;
        report(now);
      }
      const { growth, rain } = weather(garden.epoch, now);
      if (!zoomed && !dragging && !reduced && (idle += dt) > 12) toYaw += dt * 0.042;
      const speed = dragging ? 23 : 6;
      const ease = (a: number, b: number) => (reduced ? b : T.MathUtils.damp(a, b, speed, dt));
      yaw = ease(yaw, toYaw);
      pitch = ease(pitch, toPitch);
      azimuth = ease(azimuth, toAzimuth);
      elevation = ease(elevation, toElevation);
      detail = ease(detail, tab === "farm" ? 1 : 0);
      darkness = reduced ? Number(night) : T.MathUtils.damp(darkness, Number(night), 3.4, dt);
      close = reduced
        ? Number(zoomed)
        : T.MathUtils.clamp(close + (zoomed ? 1 : -1) * dt * 0.84, 0, 1);
      const local = close >= 0.56;
      const fade = 1 - T.MathUtils.smoothstep(Math.abs(close - 0.56), 0, 0.18);
      mist.visible = fade > 0;
      mist.material.uniforms.fade.value = fade;
      earth.root.visible = !local;
      city.root.visible = local;
      scene.fog = local ? fog : null;
      const t = reduced ? 0 : time;
      if (!local) {
        const zoom = T.MathUtils.smoothstep(close, 0.04, 0.61);
        const distance =
          3 *
          Math.sqrt(1 + 1 / (Math.tan(camera.fov * rad * 0.5) * 0.81 * Math.min(1, aspect)) ** 2);
        camera.position.set(0, 0, T.MathUtils.lerp(distance, 3.4, zoom));
        camera.rotation.set(0, 0, 0);
        earth.planet.rotation.set(pitch, yaw, 0, "XYZ");
        earth.animate(
          t,
          index,
          aspect,
          garden,
          camera.position.z * Math.tan(camera.fov * rad * 0.5),
          zoom,
          darkness,
        );
      } else {
        const arrival = 1 - T.MathUtils.smoothstep(close, 0.56, 1);
        const distance =
          (T.MathUtils.lerp(19.35, 5.9, detail) + arrival * 18) /
          Math.max(0.72, Math.min(1, aspect));
        look.set(0.55 + 3.45 * detail, 1.68 - 1.15 * detail, 1.8 * detail + 0.45);
        const tilt = elevation + arrival * 0.56;
        camera.position.setFromSphericalCoords(distance, Math.PI / 2 - tilt, azimuth).add(look);
        camera.lookAt(look);
        fog.color.set("#c3dbe5").lerp(nightFog, darkness);
        city.animate(garden, index, now, growth, rain, t, dt, reduced, darkness);
      }
    },
    tap(x, y, move) {
      idle = 0;
      if (!move) {
        start.set(x, y);
        originYaw = zoomed ? azimuth : yaw;
        originPitch = zoomed ? elevation : pitch;
        dragging = false;
        return;
      }
      if (Math.hypot(x - start.x, y - start.y) < 0.025 && !dragging) return;
      dragging = true;
      if (zoomed) {
        toAzimuth = originYaw - (x - start.x) * 1.3;
        toElevation = T.MathUtils.clamp(originPitch + (y - start.y) * 0.9, 0.22, 1.35);
      } else {
        toYaw = originYaw + (x - start.x) * Math.max(1, aspect) * 1.5;
        toPitch = T.MathUtils.clamp(
          originPitch - ((y - start.y) * 1.5) / Math.min(1, aspect),
          -Math.PI / 2,
          Math.PI / 2,
        );
      }
    },
    release(x, y) {
      if (dragging) {
        dragging = false;
        return;
      }
      if (zoomed || !earth.root.visible) return;
      picker.setFromCamera(point.set(x, y), camera);
      const visible = earth.targets.filter((target) => target.parent?.visible);
      const hit = picker.intersectObjects([...visible, earth.surface], false)[0];
      const selected = earth.targets.findIndex((mesh) => mesh === hit?.object);
      if (selected >= 0) {
        index = selected;
        action("zoom");
      }
    },
    key(code) {
      if (code === "ArrowLeft" || code === "KeyA") action("previous");
      if (code === "ArrowRight" || code === "KeyD") action("next");
      if (code === "Space") action("zoom");
    },
  };
}
