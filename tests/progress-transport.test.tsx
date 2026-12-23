import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saveUserProgress: vi.fn(),
  getUserProgress: vi.fn(),
  resetUserProgress: vi.fn(),
}));

vi.mock("../src/lib/progress/progress.functions", () => mocks);

import { supabaseProgressTransport } from "../src/lib/progress/progress-transport";
import type { PatchOperation } from "../src/lib/progress/cloud-repository";

const board = JSON.stringify([{ tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] }]);

function operation(patch: PatchOperation["patch"]): PatchOperation {
  return {
    kind: "patch",
    id: "10000000-0000-4000-8000-000000000001",
    sequence: 1,
    expectedUserId: "00000000-0000-4000-8000-000000000064",
    problemId: "two-sum",
    patch,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saveUserProgress.mockResolvedValue({ problemId: "two-sum", entry: { whiteboard: board } });
});

describe("progress transport whiteboard persistence", () => {
  it("uses one operation ID for a combined drawing and progress save, including retries", async () => {
    const pending = operation({ whiteboard: board, completed: true });
    mocks.saveUserProgress.mockRejectedValueOnce(new Error("Connection lost"));
    await expect(supabaseProgressTransport.save(pending)).rejects.toThrow("Connection lost");
    await supabaseProgressTransport.save(pending);

    expect(mocks.saveUserProgress).toHaveBeenCalledTimes(2);
    expect(mocks.saveUserProgress).toHaveBeenNthCalledWith(1, {
      data: {
        expectedUserId: pending.expectedUserId,
        problemId: pending.problemId,
        operationId: pending.id,
        patch: pending.patch,
      },
    });
    expect(mocks.saveUserProgress.mock.calls[1]).toEqual(mocks.saveUserProgress.mock.calls[0]);
  });
});
