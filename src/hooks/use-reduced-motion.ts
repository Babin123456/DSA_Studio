import { useSyncExternalStore } from "react";

export function motionPreference() {
  return typeof window === "undefined"
    ? undefined
    : window.matchMedia?.("(prefers-reduced-motion: reduce)");
}

function subscribe(notify: () => void) {
  const query = motionPreference();
  query?.addEventListener?.("change", notify);
  return () => query?.removeEventListener?.("change", notify);
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => motionPreference()?.matches ?? false, () => false);
}
