import { getVisualization } from "./registry.ts";
import type { VisualizationDefinition } from "./types.ts";

export const LESSON_RESUME_STORAGE_KEY = "dsa-studio.lesson-resume";

export interface LessonResumeEntry {
  id: string;
  step: number;
}

export interface ResolvedLessonResume {
  definition: VisualizationDefinition;
  step: number;
  totalSteps: number;
}

type ReadableStorage = Pick<Storage, "getItem" | "removeItem">;
type WritableStorage = Pick<Storage, "setItem">;
type RemovableStorage = Pick<Storage, "removeItem">;
type VisualizationLookup = (id: string) => VisualizationDefinition | undefined;

function getBrowserStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getDefaultStepCount(definition: VisualizationDefinition): number {
  if (definition.kind === "graph") {
    return definition.generateSteps(definition.defaultInput).length;
  }
  if (definition.kind === "trace") {
    return definition.generateSteps(definition.defaultInput).length;
  }
  return definition.generateSteps(definition.defaultInput).length;
}

export function parseResumableLesson(
  raw: string | null,
  findVisualization: VisualizationLookup = getVisualization,
): ResolvedLessonResume | null {
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const candidate = parsed as Partial<LessonResumeEntry>;
  if (typeof candidate.id !== "string" || candidate.id.trim().length === 0) {
    return null;
  }
  if (typeof candidate.step !== "number" || !Number.isSafeInteger(candidate.step)) {
    return null;
  }

  const definition = findVisualization(candidate.id);
  if (!definition) {
    return null;
  }

  const totalSteps = getDefaultStepCount(definition);
  if (candidate.step < 1 || candidate.step > totalSteps) {
    return null;
  }

  return {
    definition,
    step: candidate.step,
    totalSteps,
  };
}

export function readResumableLesson(
  storage: ReadableStorage | null = getBrowserStorage(),
  findVisualization: VisualizationLookup = getVisualization,
): ResolvedLessonResume | null {
  if (!storage) return null;

  try {
    const raw = storage.getItem(LESSON_RESUME_STORAGE_KEY);
    if (!raw) return null;

    const resolved = parseResumableLesson(raw, findVisualization);
    if (!resolved) {
      storage.removeItem(LESSON_RESUME_STORAGE_KEY);
      return null;
    }
    return resolved;
  } catch {
    return null;
  }
}

export function saveResumableLesson(
  id: string,
  step: number,
  storage: WritableStorage | null = getBrowserStorage(),
  findVisualization: VisualizationLookup = getVisualization,
): boolean {
  if (!storage) return false;

  const definition = findVisualization(id);
  if (!definition) return false;

  const totalSteps = getDefaultStepCount(definition);
  if (!Number.isSafeInteger(step) || step < 1 || step > totalSteps) {
    return false;
  }

  try {
    storage.setItem(LESSON_RESUME_STORAGE_KEY, JSON.stringify({ id, step }));
    return true;
  } catch {
    return false;
  }
}

export function clearResumableLesson(storage: RemovableStorage | null = getBrowserStorage()): void {
  if (!storage) return;

  try {
    storage.removeItem(LESSON_RESUME_STORAGE_KEY);
  } catch {
    // Ignore storage access errors when clearing local resume state.
  }
}
