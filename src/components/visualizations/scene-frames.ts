type PaintScene = (now: number, reducedMotion: boolean) => boolean;

export function playSceneFrames(canvas: HTMLCanvasElement, atmosphere: boolean, paint: PaintScene) {
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  let visible = true;
  let frame = 0;
  let lastPaint = -Infinity;
  let active = false;

  function render(now: number) {
    frame = 0;
    if (!visible || document.hidden) return;
    const reducedMotion = preference.matches;
    if (active || !atmosphere || reducedMotion || now - lastPaint >= 31) {
      active = paint(now, reducedMotion);
      lastPaint = now;
    }
    if (active || (atmosphere && !reducedMotion)) {
      frame = requestAnimationFrame(render);
    }
  }

  function invalidate() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastPaint = -Infinity;
    if (visible && !document.hidden) frame = requestAnimationFrame(render);
  }

  const resize = new ResizeObserver(invalidate);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    invalidate();
  });
  resize.observe(canvas);
  intersection.observe(canvas);
  preference.addEventListener("change", invalidate);
  document.addEventListener("visibilitychange", invalidate);
  invalidate();
  return {
    invalidate,
    destroy() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      preference.removeEventListener("change", invalidate);
      document.removeEventListener("visibilitychange", invalidate);
    },
  };
}
