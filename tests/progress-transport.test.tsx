import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saveUserProgress: vi.fn(),
  saveUserWhiteboard: vi.fn(),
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
  mocks.saveUserWhiteboard.mockResolvedValue({
    problemId: "two-sum",
    entry: { whiteboard: board },
  });
  mocks.saveUserProgress.mockResolvedValue({ problemId: "two-sum", entry: { whiteboard: board } });
});

describe("progress transport whiteboard persistence", () => {
  it("uses the dedicated authenticated save for a whiteboard-only change", async () => {
    await supabaseProgressTransport.save(operation({ whiteboard: board }));

    expect(mocks.saveUserWhiteboard).toHaveBeenCalledWith({
      data: {
        expectedUserId: "00000000-0000-4000-8000-000000000064",
        problemId: "two-sum",
        whiteboard: board,
      },
    });
    expect(mocks.saveUserProgress).not.toHaveBeenCalled();
  });

  it("splits whiteboard and progress updates without losing either", async () => {
    await supabaseProgressTransport.save(operation({ whiteboard: board, completed: true }));

    expect(mocks.saveUserWhiteboard).toHaveBeenCalledOnce();
    expect(mocks.saveUserProgress).toHaveBeenCalledWith({
      data: {
        expectedUserId: "00000000-0000-4000-8000-000000000064",
        operationId: "10000000-0000-4000-8000-000000000001",
        problemId: "two-sum",
        patch: { completed: true },
      },
    });
  });
});
