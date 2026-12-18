import { afterEach, expect, it } from "vitest";
import {
  capacity,
  manage,
  route,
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

it("adds cities to old saves without resetting the clock, fields or wallet", () => {
  const data = { ...newGarden(900), coins: 33 };
  const legacy = { ...data, cities: undefined };
  localStorage.setItem(saveKey, JSON.stringify(legacy));
  expect(readGarden()).toEqual(data);
  localStorage.setItem(
    saveKey,
    JSON.stringify({ ...data, cities: [{ level: 42, departed: -10 }] }),
  );
  expect(readGarden()).toEqual(data);
});

it("repairs individual cities without erasing a neighboring dock and voyage", () => {
  const data = newGarden(1000);
  data.cities[1] = { level: 2, departed: 1200 };
  const damaged = [{ level: -1, departed: null }, data.cities[1], { level: 1, departed: -1 }];
  localStorage.setItem(saveKey, JSON.stringify({ ...data, cities: damaged }));
  expect(readGarden()).toEqual(data);
});

it("allows independent voyages, pays only once and unlocks regional upgrades", () => {
  const start = newGarden(0);
  expect(manage(start, 0, "build", 0)).toBe(start);
  const sent = manage(start, 0, "dispatch", 100);
  expect(manage(sent, 0, "dispatch", 120)).toBe(sent);
  expect(manage(sent, 0, "collect", 20099)).toBe(sent);
  expect(route(sent.cities[0], 0).remaining).toBe(20);
  const earned = manage(sent, 0, "collect", 86400100);
  expect(earned.coins).toBe(12);
  expect(manage(earned, 0, "collect", 86400100)).toBe(earned);
  const built = manage(earned, 0, "build", 86400100);
  expect(built.coins).toBe(0);
  expect(route(built.cities[0], 0).fare).toBe(24);
  expect(built.cities[1].level).toBe(0);
  expect(built.plots).toEqual(start.plots);
});

it("preserves partial automated trips, caps offline earnings and prevents retroactive upgrades", () => {
  const rich = { ...newGarden(0), coins: 204 };
  const port = manage(manage(rich, 3, "build", 0), 3, "build", 0);
  const sailing = manage(port, 3, "dispatch", 0);
  expect(manage(sailing, 3, "build", 50000)).toBe(sailing);
  const paid = manage(sailing, 3, "collect", 50000);
  expect(paid.coins).toBe(192);
  expect(route(paid.cities[3], 50000).remaining).toBe(10);
  const complete = manage(paid, 3, "build", 50000);
  expect(manage(complete, 3, "build", 50000)).toBe(complete);
  expect(route(complete.cities[3], 86400000).income).toBe(12 * 48);
  const full = manage(complete, 3, "collect", 86400000);
  expect(full.cities[3].departed).toBeNull();
  expect(full.coins).toBe(48 + 12 * 48);
});
