import { describe, expect, it } from "vitest";
import { parseWhiteboard, serializeWhiteboard } from "../src/lib/whiteboard";

describe("whiteboard data", () => {
  it("round-trips valid drawing strokes and accepts a blank board", () => {
    const strokes = [
      { tool: "pen" as const, color: "#1d4ed8", size: 3, points: [[100, 200] as [number, number]] },
    ];

    const serialized = serializeWhiteboard(strokes);
    expect(serialized).not.toBeNull();
    if (serialized === null) throw new Error("Valid strokes failed to serialize.");
    expect(parseWhiteboard(serialized)).toEqual(strokes);
    expect(parseWhiteboard("")).toEqual([]);
  });

  it("rejects malformed or oversized saved drawings", () => {
    expect(parseWhiteboard("not-json")).toBeNull();
    expect(
      serializeWhiteboard([{ tool: "pen", color: "red", size: 3, points: [[0, 0]] }]),
    ).toBeNull();
    expect(parseWhiteboard("x".repeat(250_001))).toBeNull();
  });
});
