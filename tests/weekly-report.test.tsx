import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WeeklyProgressReport } from "@/components/pro/WeeklyProgressReport";
import { buildWeeklyProgressReport } from "@/lib/weekly-report";

afterEach(() => {
  cleanup();
});

describe("Pro weekly progress report (Issue #114)", () => {
  it("computes dated weekly summary and 3-5 actionable suggestions", () => {
    const ref = new Date("2026-12-14T12:00:00Z");
    const report = buildWeeklyProgressReport(
      [
        { problemId: "p1", title: "Two Sum", topic: "Arrays", completedAt: "2026-12-13T10:00:00Z", needsRevision: false },
        { problemId: "p2", title: "3Sum", topic: "Arrays", completedAt: "2026-12-01T10:00:00Z", needsRevision: true },
        { problemId: "p3", title: "Coin Change", topic: "DP", completedAt: null, needsRevision: false },
        { problemId: "p4", title: "Word Break", topic: "DP", completedAt: null, needsRevision: false },
      ],
      ref,
    );

    expect(report.completedThisWeek).toBe(1);
    expect(report.dueRevisionCount).toBe(1);
    expect(report.suggestions.length).toBe(3);
    expect(report.suggestions[0]?.problemId).toBe("p2");
  });

  it("gates report behind Pro entitlement and supports starting study queue", () => {
    const onQueue = vi.fn();
    const report = buildWeeklyProgressReport([
      { problemId: "p1", title: "Two Sum", topic: "Arrays", completedAt: null, needsRevision: true },
    ]);

    render(<WeeklyProgressReport isPro={false} report={report} onStartStudyQueue={onQueue} />);
    expect(screen.getByText(/Upgrade to Pro/i)).toBeTruthy();

    cleanup();
    render(<WeeklyProgressReport isPro={true} report={report} onStartStudyQueue={onQueue} />);
    fireEvent.click(screen.getByRole("button", { name: /Start study queue/i }));
    expect(onQueue).toHaveBeenCalledWith(["p1"]);
  });
});
