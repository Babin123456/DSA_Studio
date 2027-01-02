import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Mesh, RingGeometry, Scene } from "three";
import { useBreakReminder } from "@/components/arcade/useBreakReminder";
import { bloom } from "@/components/arcade/bloom";
import { rush } from "@/components/arcade/rush";
import { stack } from "@/components/arcade/stack";

describe("break reminder", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance", "setInterval", "clearInterval"] });
    sessionStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  function useFor(minutes: number) {
    act(() => {
      for (let i = 0; i < minutes; i++) {
        window.dispatchEvent(new Event("pointerdown"));
        vi.advanceTimersByTime(60_000);
      }
    });
  }
  it("requires more than 30 minutes across reloads and remembers dismissal", () => {
    const first = renderHook(useBreakReminder);
    useFor(17);
    first.unmount();
    const next = renderHook(useBreakReminder);
    useFor(13);
    expect(next.result.current.show).toBe(false);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(next.result.current.show).toBe(true);
    act(() => next.result.current.dismiss());
    expect(next.result.current.show).toBe(false);
    next.unmount();
    const after = renderHook(useBreakReminder);
    useFor(35);
    expect(after.result.current.show).toBe(false);
  });
  it("excludes idle and background time", () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const { result } = renderHook(useBreakReminder);
    act(() => {
      vi.advanceTimersByTime(60 * 60_000);
    });
    expect(result.current.show).toBe(false);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    useFor(40);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    useFor(28);
    expect(result.current.show).toBe(false);
    useFor(1);
    expect(result.current.show).toBe(true);
  });
});

function world() {
  return { scene: new Scene(), tone: vi.fn(), reduced: false, update: vi.fn() };
}

it("rewards a centered placement and ends a missed stack", () => {
  const context = world();
  const game = stack(context);
  game.tick(Math.PI / (2 * 1.24), 1);
  game.key("Space");
  expect(context.update).toHaveBeenLastCalledWith({ score: 1, perfect: true });
  game.tap(0, 0, false);
  expect(context.update).toHaveBeenLastCalledWith({ score: 1, over: true });
});

it("lets the pilot collect a crystal and lose one shield per hit", () => {
  const context = world();
  const game = rush(context);
  for (let i = 1; i <= 24; i++) game.tick(0.05, i * 0.05);
  expect(context.update).toHaveBeenLastCalledWith({ score: 6, lives: 3, over: false });
  for (let i = 25; i <= 63; i++) game.tick(0.05, i * 0.05);
  expect(context.update).toHaveBeenLastCalledWith({ score: 6, lives: 2, over: false });
});

it("supports untimed practice with predictable opening sequence, keyboard/touch steering, and clean switch to scored run", () => {
  const context = world();
  const game = rush(context);
  game.setPractice?.(true);
  expect(context.update).toHaveBeenLastCalledWith({
    score: 0,
    lives: 3,
    over: false,
    practice: true,
    practiceClears: 0,
    practiceHits: 0,
  });

  // Row 0 in practice places barrier left (-1) and crystal center (0): staying centered clears + grabs crystal without changing scored score
  for (let i = 1; i <= 34; i++) game.tick(0.05, i * 0.05);
  expect(context.update).toHaveBeenLastCalledWith({
    score: 0,
    lives: 3,
    over: false,
    practice: true,
    practiceClears: 1,
    practiceHits: 0,
  });

  // Keyboard right moves to lane +1 (safe from Row 1 center barrier, hitting Row 1 crystal in right lane)
  game.key("ArrowRight");
  for (let i = 35; i <= 88; i++) game.tick(0.05, i * 0.05);
  expect(context.update).toHaveBeenLastCalledWith({
    score: 0,
    lives: 3,
    over: false,
    practice: true,
    practiceClears: 2,
    practiceHits: 0,
  });

  // Touch tap left returns to center to clear Row 2, then steering left into Row 3's barrier logs practiceHits without ending the run
  game.tap(-0.6, 0, false);
  for (let i = 89; i <= 140; i++) game.tick(0.05, i * 0.05);
  expect(context.update).toHaveBeenLastCalledWith({
    score: 0,
    lives: 3,
    over: false,
    practice: true,
    practiceClears: 3,
    practiceHits: 0,
  });

  game.key("ArrowLeft");
  for (let i = 141; i <= 195; i++) game.tick(0.05, i * 0.05);
  const lastPracticeStats = context.update.mock.calls.at(-1)?.[0];
  expect(lastPracticeStats?.practice).toBe(true);
  expect(lastPracticeStats?.practiceHits).toBeGreaterThanOrEqual(1);
  expect(lastPracticeStats?.over).toBe(false);
  expect(lastPracticeStats?.score).toBe(0);
  expect(lastPracticeStats?.lives).toBe(3);

  // Switch back to a scored run: practice clears & hits are excluded, score/lives reset cleanly
  game.setPractice?.(false);
  expect(context.update).toHaveBeenLastCalledWith({
    score: 0,
    lives: 3,
    over: false,
  });

  // Confirm scored run starts at initial row positions and speed
  for (let i = 1; i <= 24; i++) game.tick(0.05, 10 + i * 0.05);
  expect(context.update).toHaveBeenLastCalledWith({ score: 6, lives: 3, over: false });
});

it("clears existing ripples and keeps popping in calm mode", () => {
  const context = world();
  const game = bloom(context);
  const hasRipple = () =>
    context.scene.children.some(
      (mesh) => mesh instanceof Mesh && mesh.geometry instanceof RingGeometry && mesh.visible,
    );
  game.tick(0, 0);
  game.key("Space");
  expect(hasRipple()).toBe(true);
  game.setCalm?.(true);
  expect(hasRipple()).toBe(false);
  game.key("Space");
  expect(hasRipple()).toBe(false);
  expect(context.update).toHaveBeenLastCalledWith({ score: 2 });
});
