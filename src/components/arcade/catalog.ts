import type { FarmAction, FarmView } from "./farm/garden";

export const games = {
  farm: {
    name: "Pocket Earth",
    mood: "World builder",
    color: "#87deff",
    summary:
      "Fly down from orbit. Build six waterfront cities, run ferries and grow food in the rain.",
    controls: "Drag to look around · Space to land or return · ← → switch regions",
    unit: "Coins",
  },
  bloom: {
    name: "Bubble Bloom",
    mood: "Unwind",
    color: "#80f2e0",
    summary: "Sweep through a sea of musical bubbles. No timer, just ripples.",
    controls: "Tap or drag to pop · Space pops a bubble",
    unit: "Popped",
  },
  rush: {
    name: "Neon Rush",
    mood: "Adrenaline",
    color: "#ffa4c9",
    summary: "Pilot a hovercraft. Dodge pink barriers and grab gold crystals.",
    controls: "Tap left or right to switch lanes · ← → or A D",
    unit: "Score",
  },
  stack: {
    name: "Sky Stack",
    mood: "Focus",
    color: "#ffcf8b",
    summary: "Stack floating tiles above the clouds. Line them up for a perfect fit.",
    controls: "Tap or press Space to place a tile",
    unit: "Floors",
  },
  "2048": {
    name: "2048",
    mood: "Challenge",
    color: "#fbbf24",
    summary: "Merge numbered tiles, build bigger numbers, and reach 2048.",
    controls: "Arrow keys, WASD, or swipe to merge tiles",
    unit: "Score",
  },
  "heap-harbor": {
    name: "Heap Harbor",
    mood: "Puzzle",
    color: "#5eead4",
    summary: "Dock cargo boats by priority, then send the smallest number out first.",
    controls: "Tap or click boats to swap · arrows and Enter · X to send a boat out",
    unit: "Sailed",
  },
} as const;

export type GameId = keyof typeof games;
export type Game3DId = Exclude<GameId, "2048" | "heap-harbor">;

// Explicit display order so integer-like keys such as "2048" do not jump to the front.
export const gameOrder: readonly GameId[] = [
  "farm",
  "bloom",
  "rush",
  "stack",
  "2048",
  "heap-harbor",
];

export interface Stats {
  farm?: FarmView;
  score: number;
  lives?: number;
  perfect?: boolean;
  over?: boolean;
  practice?: boolean;
  practiceClears?: number;
  practiceHits?: number;
}

export interface Player {
  action: (command: FarmAction) => void;
  pause: (paused: boolean) => void;
  setCalm?: (value: boolean) => void;
  setPractice?: (value: boolean) => void;
  setVolume: (volume: number) => void;
  sound: (enabled: boolean) => void;
  dispose: () => void;
}
