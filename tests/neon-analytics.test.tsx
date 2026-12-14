import { describe, expect, it, vi } from "vitest";
import { publishRollupSafely, rollupDailyAnalytics } from "@/lib/neon-analytics";

describe("Neon aggregate product analytics (Issue #113)", () => {
  it("rolls up daily UTC funnel counts and strips account identifiers", () => {
    const rollups = rollupDailyAnalytics([
      { eventType: "sign_in", occurredAt: "2026-12-14T01:00:00Z", accountId: "usr_1" },
      { eventType: "lesson_view", occurredAt: "2026-12-14T02:00:00Z", topic: "Graphs", accountId: "usr_1" },
      { eventType: "checkout_start", occurredAt: "2026-12-14T03:00:00Z", accountId: "usr_2" },
    ]);

    expect(rollups).toHaveLength(1);
    expect(rollups[0]).toEqual({
      utcDate: "2026-12-14",
      signIns: 1,
      lessonViews: 1,
      problemCompletes: 0,
      checkoutStarts: 1,
      checkoutCompletes: 0,
      topicTotals: { Graphs: 1 },
    });
    expect("accountId" in (rollups[0] as object)).toBe(false);
  });

  it("degrades gracefully when Neon is sleeping or over quota", async () => {
    const rollups = rollupDailyAnalytics([
      { eventType: "sign_in", occurredAt: "2026-12-14T01:00:00Z" },
    ]);
    const failingWriter = vi.fn().mockRejectedValue(new Error("Neon compute quota exceeded"));
    const result = await publishRollupSafely(rollups, failingWriter);

    expect(result.ok).toBe(false);
    expect(result.degraded).toBe(true);
    expect(result.error).toContain("quota");
  });
});
