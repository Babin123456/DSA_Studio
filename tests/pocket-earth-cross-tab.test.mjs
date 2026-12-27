/**
 * Cross-tab concurrency, idempotency, and unavailable-storage tests for
 * src/components/arcade/farm/garden.ts.
 *
 * Run with: node --experimental-strip-types tests/pocket-earth-cross-tab.test.mjs
 */

import assert from "node:assert/strict";
import {
  initGarden,
  manage,
  newGarden,
  readGarden,
  saveKey,
  tend,
  updateGarden,
  weather,
} from "../src/components/arcade/farm/garden.ts";

let data = {};
let failWrites = false;
let queue = [];

globalThis.localStorage = {
  getItem: (k) => (k in data ? data[k] : null),
  setItem: (k, v) => {
    if (failWrites) throw new Error("QuotaExceededError");
    data[k] = String(v);
  },
};

const locks = {
  request: (_name, fn) =>
    new Promise((resolve) => {
      queue.push(() => resolve(fn()));
    }),
};

const grantAll = () => {
  while (queue.length) queue.shift()();
};

Object.defineProperty(globalThis, "navigator", { value: { locks }, configurable: true });

let passed = 0;
let failed = 0;

async function test(name, fn) {
  data = {};
  failWrites = false;
  queue = [];
  try {
    await fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name}\n    ${err.message}`);
    failed++;
  }
}

await test("simultaneous harvests from two tabs keep both collections", async () => {
  const now = 1_000_000;
  const start = newGarden(now);
  // Field 0 (wheat, 45s) and field 1 (carrots, 240s) both have stored harvests.
  start.plots[1] = { crop: "carrots", planted: -240 };
  data[saveKey] = JSON.stringify(start);
  const growth = weather(start.epoch, now).growth;

  const p1 = updateGarden((g) => tend(g, 0, "wheat", growth), start, true);
  const p2 = updateGarden((g) => tend(g, 1, "carrots", growth), start, true);
  grantAll();

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.changed, true);
  assert.equal(r2.changed, true);
  const saved = readGarden();
  assert.equal(saved.coins, 6 + 24);
  assert.equal(saved.version, 2);
});

await test("simultaneous wind park purchases with 12 coins only succeed once", async () => {
  const now = 1_000_000;
  const start = newGarden(now);
  start.coins = 12;
  start.cities[2] = { level: 0, departed: now - 5_000 }; // active voyage survives
  data[saveKey] = JSON.stringify(start);

  const p1 = updateGarden((g) => manage(g, 0, "build", now), start, true);
  const p2 = updateGarden((g) => manage(g, 1, "build", now), start, true);
  grantAll();

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.changed, true);
  assert.equal(r2.changed, false);
  const saved = readGarden();
  assert.equal(saved.coins, 0);
  assert.equal(saved.cities[0].level, 1);
  assert.equal(saved.cities[1].level, 0);
  assert.equal(saved.cities[2].departed, now - 5_000);
});

await test("repeated collection of the same harvest is idempotent", async () => {
  const now = 1_000_000;
  const start = newGarden(now);
  data[saveKey] = JSON.stringify(start);
  const growth = weather(start.epoch, now).growth;

  const p1 = updateGarden((g) => tend(g, 0, "wheat", growth), start, true);
  const p2 = updateGarden((g) => tend(g, 0, "wheat", growth), start, true);
  grantAll();

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.changed, true);
  assert.equal(r2.changed, false);
  assert.equal(readGarden().coins, 6);
});

await test("keeps playing in memory when storage writes fail", async () => {
  const now = 1_000_000;
  const start = newGarden(now);
  failWrites = true;
  const growth = weather(start.epoch, now).growth;

  const p = updateGarden((g) => tend(g, 0, "wheat", growth), start, true);
  grantAll();
  const res = await p;
  assert.equal(res.changed, true);
  assert.equal(res.saved, false);
  assert.equal(res.garden.coins, 6);
});

await test("opening a second tab during a purchase does not overwrite it", async () => {
  const now = 1_000_000;
  const tab1Initial = newGarden(now);
  tab1Initial.coins = 12;
  data[saveKey] = JSON.stringify(tab1Initial);

  // Tab 2 opens with a stale snapshot before Tab 1 commits its wind park purchase.
  const tab2Stale = newGarden(now);
  const pPurchase = updateGarden((g) => manage(g, 0, "build", now), tab1Initial, true);
  const pInit = initGarden(tab2Stale, true);
  grantAll();

  const [purchaseRes, initRes] = await Promise.all([pPurchase, pInit]);
  assert.equal(purchaseRes.changed, true);
  assert.equal(initRes.changed, false);
  const saved = readGarden();
  assert.equal(saved.coins, 0);
  assert.equal(saved.cities[0].level, 1);
  assert.equal(initRes.garden.cities[0].level, 1);
});

await test("fallback without Web Locks detects stale version and retries", async () => {
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  const now = 1_000_000;
  const start = newGarden(now);
  start.coins = 12;
  data[saveKey] = JSON.stringify(start);

  // Simulate another tab committing a purchase between our initial read and write check.
  let injected = false;
  const res = await updateGarden(
    (g) => {
      if (!injected) {
        injected = true;
        const other = manage(g, 0, "build", now);
        data[saveKey] = JSON.stringify({ ...other, version: (g.version ?? 0) + 1 });
      }
      return manage(g, 1, "build", now);
    },
    start,
    true,
  );
  // Restore mocked locks for any subsequent tests.
  Object.defineProperty(globalThis, "navigator", { value: { locks }, configurable: true });

  assert.equal(res.changed, false);
  const saved = readGarden();
  assert.equal(saved.coins, 0);
  assert.equal(saved.cities[0].level, 1);
  assert.equal(saved.cities[1].level, 0);
});

await test("recovers persistence after a transient write failure", async () => {
  const now = 1_000_000;
  const start = newGarden(now);
  start.plots[1] = { crop: "carrots", planted: -240 };
  data[saveKey] = JSON.stringify(start);
  const growth = weather(start.epoch, now).growth;

  // First write fails transiently; farm keeps wheat collection in memory.
  failWrites = true;
  const p1 = updateGarden((g) => tend(g, 0, "wheat", growth), start, true, false);
  grantAll();
  const r1 = await p1;
  assert.equal(r1.changed, true);
  assert.equal(r1.saved, false);
  assert.equal(r1.garden.coins, 6);

  // Storage recovers; next action uses preferFallback=true and persists both collections.
  failWrites = false;
  const p2 = updateGarden((g) => tend(g, 1, "carrots", growth), r1.garden, true, !r1.saved);
  grantAll();
  const r2 = await p2;
  assert.equal(r2.changed, true);
  assert.equal(r2.saved, true);
  assert.equal(r2.garden.coins, 6 + 24);
  assert.equal(readGarden().coins, 6 + 24);
});

await test("recovery does not overwrite a newer version written by another tab", async () => {
  const now = 1_000_000;
  const start = newGarden(now);
  start.coins = 12;
  start.plots[1] = { crop: "carrots", planted: -240 };
  data[saveKey] = JSON.stringify({ ...start, version: 1 });
  const growth = weather(start.epoch, now).growth;

  // Tab 1 fails a write locally (version 2 only in memory).
  failWrites = true;
  const p1 = updateGarden((g) => tend(g, 0, "wheat", growth), start, true, false);
  grantAll();
  const r1 = await p1;
  assert.equal(r1.saved, false);

  // Meanwhile Tab 2 commits a newer save (version 3) with a wind park purchase.
  failWrites = false;
  const tab2Garden = { ...manage({ ...start, version: 1 }, 0, "build", now), version: 3 };
  data[saveKey] = JSON.stringify(tab2Garden);

  // Tab 1 recovers; it must rebase onto Tab 2's newer version instead of clobbering it.
  const p2 = updateGarden((g) => tend(g, 1, "carrots", growth), r1.garden, true, !r1.saved);
  grantAll();
  const r2 = await p2;
  assert.equal(r2.saved, true);
  const saved = readGarden();
  assert.equal(saved.cities[0].level, 1);
  assert.equal(saved.coins, 24);
  assert.equal(saved.version, 4);
});

await test("recovery does not overwrite an equal-version commit from another tab", async () => {
  const now = 1_000_000;
  const start = newGarden(now);
  start.coins = 12;
  start.plots[1] = { crop: "carrots", planted: -240 };
  data[saveKey] = JSON.stringify({ ...start, version: 1 });
  const growth = weather(start.epoch, now).growth;

  // Tab 1 fails a write locally (reaches version 2 only in memory).
  failWrites = true;
  const pA = updateGarden((g) => tend(g, 0, "wheat", growth), start, true, false);
  grantAll();
  const rA = await pA;
  assert.equal(rA.saved, false);
  assert.equal(rA.garden.version, 2);

  // Tab 2 saves through the normal path from version 1 and also reaches version 2.
  failWrites = false;
  const pB = updateGarden((g) => manage(g, 0, "build", now), start, true, false);
  grantAll();
  const rB = await pB;
  assert.equal(rB.saved, true);
  assert.equal(rB.garden.version, 2);

  // Tab 1 recovers; equal stored version must be preserved rather than overwritten.
  const pRecover = updateGarden((g) => tend(g, 1, "carrots", growth), rA.garden, true, !rA.saved);
  grantAll();
  const rRecover = await pRecover;
  assert.equal(rRecover.saved, true);
  const saved = readGarden();
  assert.equal(saved.cities[0].level, 1);
  assert.equal(saved.coins, 24);
  assert.equal(saved.version, 3);
});

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed) process.exit(1);
