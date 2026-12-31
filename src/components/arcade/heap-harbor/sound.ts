export function createHeapHarborSound() {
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

  function tone(
    frequency: number,
    duration: number,
    type: OscillatorType = "triangle",
    peak = 0.05,
  ) {
    const audio = ensureContext();
    if (!audio) return;
    try {
      const start = audio.currentTime;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch {
      // Restricted devices can ignore arcade audio.
    }
  }

  return {
    setEnabled(value: boolean) {
      enabled = value;
    },
    dock() {
      tone(392, 0.12);
    },
    swap() {
      tone(523, 0.1);
      tone(659, 0.12);
    },
    warn() {
      tone(196, 0.16, "square", 0.03);
    },
    sail() {
      tone(330, 0.14);
      tone(494, 0.18);
    },
    complete() {
      tone(523, 0.12);
      tone(659, 0.14);
      tone(784, 0.2);
    },
    dispose() {
      if (context) {
        void context.close();
        context = null;
      }
    },
  };
}
