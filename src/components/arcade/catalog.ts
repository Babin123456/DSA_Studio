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
} as const;

export type GameId = keyof typeof games;

export interface Stats {
  farm?: FarmView;
  score: number;
  lives?: number;
  perfect?: boolean;
  over?: boolean;
}

export interface Player {
  action: (command: FarmAction) => void;
  pause: (paused: boolean) => void;
  sound: (enabled: boolean) => void;
  dispose: () => void;
}
