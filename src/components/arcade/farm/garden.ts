export const crops = {
  wheat: { name: "Wheat", seconds: 45, value: 6 },
  carrots: { name: "Carrots", seconds: 240, value: 24 },
  pumpkins: { name: "Pumpkins", seconds: 1800, value: 120 },
};
export type Crop = keyof typeof crops;

export const sites = [
  { name: "Congo Grove", lon: 22, lat: -3, price: 0 },
  { name: "Deccan Hills", lon: 78, lat: 19, price: 0 },
  { name: "Danube Vale", lon: 20, lat: 47, price: 0 },
  { name: "Great Plains", lon: -100, lat: 40, price: 30 },
  { name: "Amazon Bend", lon: -58, lat: -12, price: 90 },
  { name: "Sunset Downs", lon: 137, lat: -24, price: 180 },
];

interface Plot {
  crop: Crop | null;
  planted: number;
}
export interface Garden {
  epoch: number;
  coins: number;
  plots: (Plot | null)[];
}

export const saveKey = "dsa-studio:pocket-earth:v1";
export const capacity = 12;
export type FarmAction = "previous" | "next" | "focus" | "zoom" | "unlock" | Crop;
export interface FarmView {
  index: number;
  progress: number;
  crop: Crop | null;
  locked: boolean;
  harvests: number;
  ready: number;
  rain: boolean;
  weatherSeconds: number;
  secondsLeft: number;
  saved: boolean;
  zoomed: boolean;
}

export function newGarden(now: number): Garden {
  return {
    epoch: now,
    coins: 0,
    plots: sites.map((site, i) =>
      site.price
        ? null
        : i === 0
          ? { crop: "wheat", planted: -69 }
          : i === 1
            ? { crop: "carrots", planted: -135 }
            : { crop: null, planted: 0 },
    ),
  };
}

export function readGarden(): Garden | null {
  try {
    const raw = localStorage.getItem(saveKey);
    if (!raw) return null;
    const data: Garden = JSON.parse(raw);
    if (
      !Number.isSafeInteger(data.epoch) ||
      !Number.isSafeInteger(data.coins) ||
      data.coins < 0 ||
      !Array.isArray(data.plots) ||
      data.plots.length !== sites.length ||
      !data.plots.every((p, i) =>
        p === null
          ? sites[i].price > 0
          : p &&
            Number.isFinite(p.planted) &&
            (p.crop === null || (typeof p.crop === "string" && Object.hasOwn(crops, p.crop))),
      )
    )
      return null;
    return data;
  } catch {
    return null;
  }
}

// Count the first 18 seconds of every minute twice, including while the app is closed.
export function weather(epoch: number, now: number) {
  const elapsed = Math.max(0, (now - epoch) / 1000);
  const phase = elapsed % 60;
  const rain = phase < 18;
  return {
    growth: elapsed + 18 * Math.floor(elapsed / 60) + Math.min(18, phase),
    rain,
    weatherSeconds: Math.ceil((rain ? 18 : 60) - phase),
  };
}

export function yieldAt(plot: Plot | null, growth: number) {
  if (!plot?.crop) return { harvests: 0, progress: 0, secondsLeft: 0 };
  const duration = crops[plot.crop].seconds;
  const age = Math.max(0, growth - plot.planted);
  const harvests = Math.min(capacity, Math.floor(age / duration));
  const progress = harvests === capacity ? 1 : (age % duration) / duration;
  return {
    harvests,
    progress,
    secondsLeft:
      harvests === capacity
        ? 0
        : Math.ceil(realSeconds(growth + duration - (age % duration)) - realSeconds(growth)),
  };
}

// Inverse of the growth clock. Each 60s weather cycle delivers 78s of growth.
function realSeconds(growth: number) {
  const phase = growth % 78;
  return Math.floor(growth / 78) * 60 + Math.min(phase, 36) / 2 + Math.max(phase - 36, 0);
}

export function tend(
  garden: Garden,
  index: number,
  action: Crop | "unlock",
  growth: number,
): Garden {
  const plot = garden.plots[index];
  const plots = garden.plots.slice();
  if (action === "unlock") {
    if (plot || garden.coins < sites[index].price) return garden;
    plots[index] = { crop: null, planted: growth };
    return { ...garden, coins: garden.coins - sites[index].price, plots };
  }
  if (!plot) return garden;
  const { harvests } = yieldAt(plot, growth);
  if (plot.crop && harvests === 0) return garden;
  const coins = garden.coins + (plot.crop ? crops[plot.crop].value * harvests : 0);
  // Collecting the same crop keeps any progress toward its next harvest.
  const keep = plot.crop === action && harvests < capacity;
  plots[index] = {
    crop: action,
    planted: keep ? plot.planted + harvests * crops[action].seconds : growth,
  };
  return { ...garden, coins, plots };
}
