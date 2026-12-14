import { describe, expect, it } from "vitest";
import {
  evaluateRecommendationsTimeSplit,
  recommendPracticeProblems,
  type InteractionRecord,
  type RecommendationCandidate,
} from "@/lib/recommendations";

const CATALOG: RecommendationCandidate[] = [
  { id: "two-sum", title: "Two Sum", topic: "Arrays", difficulty: "Easy", completed: true, needsRevision: false },
  { id: "max-subarray", title: "Maximum Subarray", topic: "Arrays", difficulty: "Medium", completed: false, needsRevision: false },
  { id: "coin-change", title: "Coin Change", topic: "DP", difficulty: "Medium", completed: false, needsRevision: true },
  { id: "climb-stairs", title: "Climbing Stairs", topic: "DP", difficulty: "Easy", completed: false, needsRevision: false },
  { id: "num-islands", title: "Number of Islands", topic: "Graphs", difficulty: "Medium", completed: false, needsRevision: false },
  { id: "word-ladder", title: "Word Ladder", topic: "Graphs", difficulty: "Hard", completed: false, needsRevision: false },
];

describe("evaluated recommendation layer (Issue #115)", () => {
  it("prioritizes due revision and weak topics with human-readable reasons", () => {
    const recs = recommendPracticeProblems(CATALOG, { targetDifficulty: "Medium", limit: 3 });
    expect(recs).toHaveLength(3);
    expect(recs[0]?.problemId).toBe("coin-change");
    expect(recs[0]?.reason).toContain("Due for revision");
  });

  it("provides useful recommendations for a brand-new account", () => {
    const freshCatalog = CATALOG.map((c) => ({ ...c, completed: false, needsRevision: false }));
    const recs = recommendPracticeProblems(freshCatalog, { targetDifficulty: "Easy", limit: 3 });
    expect(recs).toHaveLength(3);
    expect(recs[0]?.difficulty).toBe("Easy");
  });

  it("evaluates offline using a leakage-free time-based split", () => {
    const interactions: InteractionRecord[] = [
      { problemId: "two-sum", topic: "Arrays", completedAt: "2026-12-01T10:00:00Z", completed: true },
      { problemId: "coin-change", topic: "DP", completedAt: "2026-12-10T10:00:00Z", completed: true },
      { problemId: "num-islands", topic: "Graphs", completedAt: "2026-12-11T10:00:00Z", completed: true },
    ];

    const metrics = evaluateRecommendationsTimeSplit(
      CATALOG,
      interactions,
      "2026-12-05T00:00:00Z",
      5,
    );
    expect(metrics.leakageFree).toBe(true);
    expect(metrics.totalEvaluated).toBe(2);
    expect(metrics.hitRateAtK).toBeGreaterThan(0);
    expect(metrics.topicCoverage).toBeGreaterThanOrEqual(2);
  });
});
