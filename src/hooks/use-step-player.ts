import { useEffect, useState } from "react";
import { useReducedMotion } from "./use-reduced-motion";

export function useStepPlayer(totalSteps: number, speed: number, initialIndex = 0) {
  const reducedMotion = useReducedMotion();
  const lastIndex = Math.max(0, totalSteps - 1);
  const [index, setIndex] = useState(() => Math.max(0, Math.min(initialIndex, lastIndex)));
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      setPlaying(false);
      return;
    }
    if (!playing || index >= lastIndex) return;
    const timer = setTimeout(() => {
      const next = index + 1;
      setIndex(next);
      if (next === lastIndex) setPlaying(false);
    }, 700 / speed);
    return () => clearTimeout(timer);
  }, [playing, index, lastIndex, speed, reducedMotion]);

  const seek = (step: number) => {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(step, lastIndex)));
  };

  const toggle = () => {
    if (reducedMotion || lastIndex === 0) return;
    if (!playing && index === lastIndex) setIndex(0);
    setPlaying(!playing);
  };

  return {
    index,
    reducedMotion,
    playing: playing && !reducedMotion,
    next: () => seek(index + 1),
    prev: () => seek(index - 1),
    reset: () => seek(0),
    seek,
    toggle,
    atStart: index === 0,
    atEnd: index >= lastIndex,
  };
}
