import { useEffect, useState } from "react";

const threshold = 30 * 60_000;
const idleAfter = 90_000;
const storageKey = "dsa-studio:break-time";

function save(value: string) {
  try {
    sessionStorage.setItem(storageKey, value);
  } catch {
    // In restricted tabs the in-memory timer still works across workspace routes.
  }
}

export function useBreakReminder() {
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (done || show) return;
    let elapsed = 0;
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored === "done") return;
      elapsed = Math.max(0, Number(stored) || 0);
    } catch {
      // Storage may be blocked.
    }

    let lastTick = performance.now();
    let activeUntil = document.hidden ? lastTick : lastTick + idleAfter;
    function tick() {
      const now = performance.now();
      elapsed += Math.max(0, Math.min(activeUntil, now) - lastTick);
      lastTick = now;
      save(String(elapsed));
      if (
        elapsed > threshold &&
        !document.hidden &&
        now <= activeUntil &&
        !document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        setShow(true);
      }
    }
    function activity() {
      if (document.hidden) return;
      const now = performance.now();
      if (now > activeUntil) tick();
      activeUntil = now + idleAfter;
    }
    function visibility() {
      tick();
      activeUntil = lastTick + (document.hidden ? 0 : idleAfter);
    }
    const events = ["keydown", "pointerdown", "pointermove", "scroll", "wheel"];
    for (const event of events)
      window.addEventListener(event, activity, { passive: true, capture: true });
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", tick);
    const interval = window.setInterval(tick, 5000);
    return () => {
      window.clearInterval(interval);
      for (const event of events) window.removeEventListener(event, activity, true);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", tick);
    };
  }, [done, show]);

  function dismiss() {
    setDone(true);
    setShow(false);
    save("done");
  }
  return { show, dismiss };
}
