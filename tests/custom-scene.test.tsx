import { describe, expect, it } from "vitest";
import { clampPosition, SCENE_HEIGHT, SCENE_WIDTH } from "@/lib/visualizations/custom-scene";

describe("clampPosition", () => {
  it.each([
    ["x", SCENE_WIDTH / 2 - 10],
    ["y", SCENE_HEIGHT / 2 - 10],
    ["z", 180],
  ] as const)("uses the lower %s bound for non-finite coordinates", (axis, limit) => {
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(clampPosition(axis, value)).toBe(-limit);
    }
  });

  it("rounds and clamps finite coordinates", () => {
    expect(clampPosition("x", 12.6)).toBe(13);
    expect(clampPosition("y", -SCENE_HEIGHT)).toBe(-SCENE_HEIGHT / 2 + 10);
    expect(clampPosition("z", 181)).toBe(180);
  });
});
