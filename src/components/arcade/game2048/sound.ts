export function createGame2048Sound() {
  let context: AudioContext | null = null;
  let enabled = false;

  function ensureContext(): AudioContext | null {
    if (!enabled || typeof window === "undefined" || typeof window.AudioContext !== "function") {
      return null;
    }
    try {
      context ??= new window.AudioContext();
      if (context.state === "suspended") void context.resume();
      return context;
    } catch {
      return null;
    }
  }

  function playNote(frequency: number, duration: number, delay = 0, peak = 0.055) {
    const audio = ensureContext();
    if (!audio) return;
    try {
      const start = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch {
      // Ignore audio errors on restricted devices.
    }
  }

  return {
    setEnabled(value: boolean) {
      enabled = value;
    },
    move() {
      playNote(210, 0.06, 0, 0.025);
    },
    merge(highestMerged: number) {
      const rank = Math.max(1, Math.min(12, Math.log2(Math.max(2, highestMerged))));
      const base = 240 * Math.pow(2, (rank - 1) / 10);
      playNote(base, 0.14, 0, 0.05);
    },
    win() {
      playNote(523.25, 0.18, 0, 0.06);
      playNote(659.25, 0.2, 0.09, 0.06);
      playNote(783.99, 0.34, 0.18, 0.065);
    },
    over() {
      playNote(280, 0.16, 0, 0.045);
      playNote(210, 0.26, 0.11, 0.045);
    },
    dispose() {
      if (!context) return;
      void context.close().catch(() => {
        // Already closed or unsupported.
      });
      context = null;
    },
  };
}
