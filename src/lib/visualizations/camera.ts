export interface SceneCamera {
  yaw: number;
  pitch: number;
  zoom: number;
}

export const DEFAULT_SCENE_CAMERA: SceneCamera = { yaw: -22, pitch: 24, zoom: 100 };
export const ORBIT_LIMITS = {
  minYaw: -180,
  maxYaw: 180,
  minPitch: -55,
  maxPitch: 55,
  minZoom: 60,
  maxZoom: 150,
};

export function orbitCamera(
  camera: SceneCamera,
  horizontal: number,
  vertical: number,
): SceneCamera {
  const yaw = ((((camera.yaw + horizontal + 180) % 360) + 360) % 360) - 180;
  const pitch = Math.max(
    ORBIT_LIMITS.minPitch,
    Math.min(ORBIT_LIMITS.maxPitch, camera.pitch + vertical),
  );
  return { ...camera, yaw, pitch };
}
