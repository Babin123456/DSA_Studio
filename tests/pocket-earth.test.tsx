import { afterEach, expect, it } from "vitest";
import {
  capacity,
  newGarden,
  readGarden,
  saveKey,
  tend,
  weather,
  yieldAt,
} from "@/components/arcade/farm/garden";

afterEach(() => localStorage.removeItem(saveKey));

it("applies rain bonuses over partial showers and complete offline cycles", () => {
  expect(weather(1000, 900)).toEqual({ growth: 0, rain: true, weatherSeconds: 18 });
  expect(weather(1000, 18000).growth).toBe(34);
  expect(weather(1000, 19000)).toEqual({ growth: 36, rain: false, weatherSeconds: 42 });
  expect(weather(1000, 126000)).toEqual({ growth: 166, rain: true, weatherSeconds: 13 });
});

it("keeps progress when collecting, switches crops only at harvest and pays once", () => {
  const start = newGarden(0);
  const planted = tend(start, 2, "wheat", 0);
  expect(tend(planted, 2, "pumpkins", 40)).toBe(planted);
  const collected = tend(planted, 2, "wheat", 100);
  expect(collected.coins).toBe(12);
  expect(yieldAt(collected.plots[2], 100).secondsLeft).toBe(28);
  expect(tend(collected, 2, "wheat", 100)).toBe(collected);
  const changed = tend(collected, 2, "pumpkins", 135);
  expect(changed.coins).toBe(18);
  expect(yieldAt(changed.plots[2], 135).secondsLeft).toBe(1386);
});

it("limits offline storage and debits each field unlock exactly once", () => {
  const start = newGarden(0);
  expect(tend(start, 3, "unlock", 0)).toBe(start);
  expect(tend(start, 3, "carrots", 0)).toBe(start);
  const growth = weather(0, 86_400_000).growth;
  const full = tend(start, 0, "wheat", growth);
  expect(full.coins).toBe(6 * capacity);
  expect(yieldAt(full.plots[0], growth).harvests).toBe(0);
  const unlocked = tend(full, 3, "unlock", growth);
  expect(unlocked.coins).toBe(full.coins - 30);
  expect(tend(unlocked, 3, "unlock", growth)).toBe(unlocked);
  expect(tend(unlocked, 3, "carrots", growth).plots[3]?.crop).toBe("carrots");
});

it("restores valid saves and ignores damaged data", () => {
  const garden = newGarden(1000);
  localStorage.setItem(saveKey, JSON.stringify(garden));
  expect(readGarden()).toEqual(garden);
  localStorage.setItem(saveKey, JSON.stringify({ ...garden, coins: -3 }));
  expect(readGarden()).toBeNull();
  localStorage.setItem(saveKey, "{");
  expect(readGarden()).toBeNull();
});
