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
  version?: number;
  epoch: number;
  coins: number;
  plots: (Plot | null)[];
  cities: City[];
}

interface City {
  level: number;
  departed: number | null;
}
export const projects = [
  { name: "Wind park", price: 12, benefit: "Double ferry income" },
  { name: "Freight dock", price: 48, benefit: "Run up to 12 trips offline" },
  { name: "Skyline", price: 144, benefit: "Double income again" },
];
const tripSeconds = 20;
function newCities() {
  return sites.map(() => ({ level: 0, departed: null }));
}

export function route(city: City, now: number) {
  const age = city.departed === null ? 0 : Math.max(0, (now - city.departed) / 1000);
  const limit = city.level >= 2 ? 12 : 1;
  const trips = Math.min(limit, Math.floor(age / tripSeconds));
  const fare = city.level === 3 ? 48 : city.level ? 24 : 12;
  return {
    level: city.level,
    sailing: city.departed !== null,
    fare,
    income: fare * trips,
    trips,
    limit,
    progress: trips === limit ? 1 : (age % tripSeconds) / tripSeconds,
    remaining: trips === limit ? 0 : Math.ceil(tripSeconds - (age % tripSeconds)),
  };
}

export type CityAction = "dispatch" | "collect" | "build";
export function manage(garden: Garden, index: number, command: CityAction, now: number): Garden {
  const city = garden.cities[index];
  const trip = route(city, now);
  const cities = garden.cities.slice();
  if (command === "dispatch") {
    if (trip.sailing) return garden;
    cities[index] = { ...city, departed: now };
    return { ...garden, cities };
  }
  if (command === "collect") {
    if (!trip.income) return garden;
    // Automated routes keep their fractional progress until the store fills up.
    const departed =
      trip.trips === trip.limit ? null : city.departed! + trip.trips * tripSeconds * 1000;
    cities[index] = { ...city, departed };
    return { ...garden, cities, coins: garden.coins + trip.income };
  }
  const project = projects[city.level];
  if (!project || garden.coins < project.price || trip.income) return garden;
  cities[index] = { ...city, level: city.level + 1 };
  return { ...garden, cities, coins: garden.coins - project.price };
}

export const saveKey = "dsa-studio:pocket-earth:v1";
export const capacity = 12;
export type FarmAction =
  | "previous"
  | "next"
  | "focus"
  | "zoom"
  | "lighting"
  | "unlock"
  | "city"
  | "farm"
  | CityAction
  | Crop;
export interface FarmView {
  night: boolean;
  tab: "city" | "farm";
  route: ReturnType<typeof route>;
  completed: number;
  earnings: number[];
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
    cities: newCities(),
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
      (data.version !== undefined && (!Number.isSafeInteger(data.version) || data.version < 0)) ||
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
    // Upgrade original farm saves without changing the crop clock or wallet.
    const cities = Array.isArray(data.cities) ? data.cities : [];
    data.cities = newCities().map((fallback, i) => {
      const city = cities[i];
      if (
        !city ||
        !Number.isInteger(city.level) ||
        city.level < 0 ||
        city.level > projects.length ||
        (city.departed !== null && (!Number.isSafeInteger(city.departed) || city.departed < 0))
      )
        return fallback;
      return city;
    });
    return data;
  } catch {
    return null;
  }
}

export function saveGarden(garden: Garden): boolean {
  try {
    localStorage.setItem(saveKey, JSON.stringify(garden));
    return true;
  } catch {
    return false;
  }
}

export interface GardenUpdateResult {
  garden: Garden;
  changed: boolean;
  saved: boolean;
}

/**
 * Serialize Pocket Earth read-modify-write updates across tabs using Web Locks
 * when available, and bump `version` on each committed change.
 *
 * NOTE: `localStorage` has no atomic compare-and-swap primitive. When Web Locks
 * (`navigator.locks.request`) is unavailable, this fallback performs best-effort
 * version checking and retries on conflict, but two tabs can still race between
 * the final version read and `setItem`. Callers can use `hasWebLocks()` to
 * surface the degraded cross-tab guarantee.
 */
export function hasWebLocks(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.locks !== "undefined" &&
    typeof navigator.locks.request === "function"
  );
}

export async function updateGarden(
  mutate: (current: Garden) => Garden,
  fallback: Garden,
  useStorage: boolean,
  preferFallback = false,
): Promise<GardenUpdateResult> {
  const apply = (): GardenUpdateResult => {
    const stored = useStorage ? readGarden() : null;
    const storedConflicts = stored !== null && (stored.version ?? 0) >= (fallback.version ?? 0);
    const current = preferFallback && !storedConflicts ? fallback : (stored ?? fallback);
    const next = mutate(current);
    if (next === current) {
      if (preferFallback && useStorage && !storedConflicts) {
        return { garden: current, changed: false, saved: saveGarden(current) };
      }
      return { garden: current, changed: false, saved: stored !== null };
    }
    const versioned: Garden = { ...next, version: (current.version ?? 0) + 1 };
    const saved = useStorage ? saveGarden(versioned) : false;
    return { garden: versioned, changed: true, saved };
  };
  if (useStorage && hasWebLocks()) {
    return navigator.locks.request(saveKey, apply);
  }
  if (!useStorage || preferFallback) return apply();
  const maxRetries = 4;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const before = readGarden();
    const expectedVersion = before?.version ?? 0;
    const current = before ?? fallback;
    const next = mutate(current);
    if (next === current) {
      return { garden: current, changed: false, saved: before !== null };
    }
    const latest = readGarden();
    if ((latest?.version ?? 0) !== expectedVersion) continue;
    const versioned: Garden = { ...next, version: expectedVersion + 1 };
    const saved = saveGarden(versioned);
    return { garden: versioned, changed: true, saved };
  }
  return apply();
}

/**
 * Initialize a tab's Pocket Earth state through the same serialized persistence
 * path as actions, adopting any existing save instead of overwriting it.
 */
export async function initGarden(fallback: Garden, useStorage = true): Promise<GardenUpdateResult> {
  return updateGarden(
    (current) => (current === fallback ? { ...current } : current),
    fallback,
    useStorage,
  );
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
