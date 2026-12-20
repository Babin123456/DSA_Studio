import { emptyScene, sceneSchema, type CustomScene } from "./custom-scene";

const prefix = "dsa-studio.custom-scene.";
const draftKey = "dsa-studio.custom-scene-draft";
export const MAX_SCENE_FILE_SIZE = 512 * 1024;

export function readSceneLibrary() {
  try {
    const storage = window.localStorage;
    return Object.keys(storage)
      .flatMap((key) => {
        if (!key.startsWith(prefix)) return [];
        const raw = storage.getItem(key);
        if (!raw) return [];
        try {
          const scene = sceneSchema.safeParse(JSON.parse(raw));
          return scene.success && key === prefix + scene.data.id ? [scene.data] : [];
        } catch {
          return [];
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export function readSceneDraft(): CustomScene {
  try {
    const raw = window.sessionStorage.getItem(draftKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.name === "string" && !parsed.name.trim()) parsed.name = "Untitled scene";
      return sceneSchema.parse(parsed);
    }
  } catch {
    // A blocked or invalid draft never prevents opening the editor.
  }
  return emptyScene();
}

export function keepSceneDraft(scene: CustomScene) {
  try {
    window.sessionStorage.setItem(draftKey, JSON.stringify(scene));
  } catch {
    // Explicit save and export remain available when session storage is blocked.
  }
}

export function saveScene(scene: CustomScene) {
  window.localStorage.setItem(prefix + scene.id, JSON.stringify(scene));
}

export function deleteSavedScene(id: string) {
  window.localStorage.removeItem(prefix + id);
}
