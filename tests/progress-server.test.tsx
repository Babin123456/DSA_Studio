import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  userId: "00000000-0000-4000-8000-000000000064",
}));

vi.mock("../src/lib/auth/auth.middleware", () => ({
  authMiddleware: {},
}));

// Execute server handlers locally with a mocked
// authenticated context and Supabase client.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({
      validator: (schema: { parse: (input: unknown) => unknown }) => ({
        handler:
          (
            handler: (args: {
              data: unknown;
              context: {
                user: { id: string };
                supabase: {
                  from: typeof mocks.from;
                  rpc: typeof mocks.rpc;
                };
              };
            }) => unknown,
          ) =>
          async ({ data }: { data: unknown }) =>
            handler({
              data: schema.parse(data),
              context: {
                user: { id: mocks.userId },
                supabase: {
                  from: mocks.from,
                  rpc: mocks.rpc,
                },
              },
            }),
      }),
    }),
  }),
}));

import {
  getUserProgress,
  saveUserProgress,
  saveUserWhiteboard,
  resetUserProgress,
} from "../src/lib/progress/progress.functions";

import {
  progressPatchSchema,
  progressSessionSchema,
  saveProgressSchema,
  saveProgressMutationSchema,
} from "../src/lib/progress/progress.schemas";

import {
  assertExpectedUser,
  toDatabasePatch,
  toProgressRecord,
  PROGRESS_COLUMNS,
} from "../src/lib/progress/progress.types";

const USER_A = mocks.userId;
const USER_B = "00000000-0000-4000-8000-000000000065";
const OPERATION_ID = "10000000-0000-4000-8000-000000000001";

const row = {
  problem_id: "two-sum",
  completed: true,
  bookmarked: false,
  needs_revision: true,
  notes: "Use a hash map",
  whiteboard: "",
  completed_at: "2026-12-05T10:00:00Z",
  last_revised_at: null,
};

beforeEach(() => {
  mocks.from.mockReset();
  mocks.rpc.mockReset();
});

// ==========================================
// INPUT VALIDATION
// ==========================================

describe("progress input validation", () => {
  it("accepts a valid authenticated request", () => {
    expect(
      progressSessionSchema.safeParse({
        expectedUserId: USER_A,
      }).success,
    ).toBe(true);
  });

  it("rejects invalid user IDs", () => {
    expect(
      progressSessionSchema.safeParse({
        expectedUserId: "invalid-user",
      }).success,
    ).toBe(false);
  });

  it("rejects blank problem IDs", () => {
    expect(
      saveProgressSchema.safeParse({
        expectedUserId: USER_A,
        problemId: "   ",
        patch: { completed: true },
      }).success,
    ).toBe(false);
  });

  it("rejects empty patches", () => {
    expect(progressPatchSchema.safeParse({}).success).toBe(false);
  });

  it("rejects unauthorized database fields", () => {
    expect(
      progressPatchSchema.safeParse({
        completed: true,
        user_id: USER_B,
      }).success,
    ).toBe(false);
  });

  it("accepts queued whiteboards but keeps them out of the atomic progress RPC", () => {
    const whiteboard = JSON.stringify([
      { tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] },
    ]);

    expect(progressPatchSchema.safeParse({ whiteboard }).success).toBe(true);
    expect(
      saveProgressSchema.safeParse({
        expectedUserId: USER_A,
        problemId: "two-sum",
        patch: { whiteboard },
      }).success,
    ).toBe(true);
    expect(
      saveProgressMutationSchema.safeParse({
        expectedUserId: USER_A,
        problemId: "two-sum",
        operationId: OPERATION_ID,
        patch: { whiteboard },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid timestamps", () => {
    expect(
      progressPatchSchema.safeParse({
        completedAt: "invalid-date",
      }).success,
    ).toBe(false);
  });

  it("accepts false, empty notes and null values", () => {
    expect(
      progressPatchSchema.safeParse({
        completed: false,
        notes: "",
        completedAt: null,
      }).success,
    ).toBe(true);
  });

  it("rejects unpaired UTF-16 surrogates in notes", () => {
    expect(
      progressPatchSchema.safeParse({
        notes: "\uD83D",
      }).success,
    ).toBe(false);

    expect(
      progressPatchSchema.safeParse({
        notes: "\uDE80",
      }).success,
    ).toBe(false);
  });

  it("accepts valid Unicode surrogate pairs", () => {
    expect(
      progressPatchSchema.safeParse({
        notes: "Completed \uD83D\uDE80",
      }).success,
    ).toBe(true);
  });

  it("rejects unpaired surrogates at the server boundary", async () => {
    await expect(
      saveUserProgress({
        data: {
          expectedUserId: USER_A,
          operationId: OPERATION_ID,
          problemId: "two-sum",
          patch: {
            notes: "\uD83D",
          },
        },
      }),
    ).rejects.toThrow();

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects null characters in notes", () => {
    expect(
      progressPatchSchema.safeParse({
        notes: "invalid\0note",
      }).success,
    ).toBe(false);
  });
});

// ==========================================
// DATABASE FIELD MAPPING
// ==========================================

describe("progress database mapping", () => {
  it("converts database rows to frontend records", () => {
    expect(toProgressRecord(row)).toEqual({
      problemId: "two-sum",
      entry: {
        completed: true,
        bookmarked: false,
        needsRevision: true,
        notes: "Use a hash map",
        whiteboard: "",
        completedAt: "2026-12-05T10:00:00Z",
        lastRevisedAt: null,
      },
    });
  });

  it("converts only supplied fields", () => {
    expect(
      toDatabasePatch({
        needsRevision: true,
      }),
    ).toEqual({
      needs_revision: true,
    });
  });

  it("preserves false, empty strings and null", () => {
    expect(
      toDatabasePatch({
        completed: false,
        bookmarked: false,
        notes: "",
        completedAt: null,
      }),
    ).toEqual({
      completed: false,
      bookmarked: false,
      notes: "",
      completed_at: null,
    });
  });

  it("maps a whiteboard update as an independent progress field", () => {
    const whiteboard = JSON.stringify([
      { tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] },
    ]);

    expect(progressPatchSchema.safeParse({ whiteboard }).success).toBe(true);
    expect(progressPatchSchema.safeParse({ whiteboard: "not-json" }).success).toBe(false);
    expect(toDatabasePatch({ whiteboard })).toEqual({ whiteboard });
  });

  it("allows matching session identity", () => {
    expect(() => assertExpectedUser(USER_A, USER_A)).not.toThrow();
  });

  it("rejects changed session identity", () => {
    expect(() => assertExpectedUser(USER_A, USER_B)).toThrow(
      "Your authentication session has changed.",
    );
  });
});

// ==========================================
// SERVER FUNCTION BEHAVIOR
// ==========================================

describe("authenticated progress functions", () => {
  it("rejects reads after an account switch", async () => {
    await expect(
      getUserProgress({
        data: { expectedUserId: USER_B },
      }),
    ).rejects.toThrow("Your authentication session has changed.");

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects stale writes from another account", async () => {
    await expect(
      saveUserProgress({
        data: {
          expectedUserId: USER_B,
          operationId: OPERATION_ID,
          problemId: "two-sum",
          patch: { completed: true },
        },
      }),
    ).rejects.toThrow("Your authentication session has changed.");

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects resets after an account switch", async () => {
    await expect(
      resetUserProgress({
        data: {
          expectedUserId: USER_B,
          operationId: OPERATION_ID,
        },
      }),
    ).rejects.toThrow("Your authentication session has changed.");

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("sends the operation ID and changed fields to the RPC", async () => {
    mocks.rpc.mockResolvedValue({
      data: { ...row, bookmarked: true },
      error: null,
    });

    const result = await saveUserProgress({
      data: {
        expectedUserId: USER_A,
        operationId: OPERATION_ID,
        problemId: "two-sum",
        patch: { bookmarked: true },
      },
    });

    expect(mocks.rpc).toHaveBeenCalledWith("apply_user_progress_operation", {
      p_expected_user_id: USER_A,
      p_operation_id: OPERATION_ID,
      p_kind: "patch",
      p_problem_id: "two-sum",
      p_patch: { bookmarked: true },
    });

    expect(result?.entry.bookmarked).toBe(true);
    expect(result?.entry.notes).toBe("Use a hash map");
  });

  it("saves a whiteboard through the field-specific RPC", async () => {
    const whiteboard = JSON.stringify([
      { tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] },
    ]);
    mocks.rpc.mockResolvedValue({
      data: { ...row, whiteboard },
      error: null,
    });

    const result = await saveUserWhiteboard({
      data: { expectedUserId: USER_A, problemId: "two-sum", whiteboard },
    });

    expect(mocks.rpc).toHaveBeenCalledWith("save_user_progress_whiteboard", {
      p_expected_user_id: USER_A,
      p_problem_id: "two-sum",
      p_whiteboard: whiteboard,
    });
    expect(result.entry.whiteboard).toBe(whiteboard);
  });

  it("loads progress using owner filters and pagination", async () => {
    const createPage = (rows: (typeof row)[]) =>
      Object.assign(
        Promise.resolve({
          data: rows,
          error: null,
        }),
        {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          gt: vi.fn().mockReturnThis(),
        },
      );

    const firstPage = createPage([row]);
    const lastPage = createPage([]);

    mocks.from.mockReturnValueOnce(firstPage).mockReturnValueOnce(lastPage);

    const result = await getUserProgress({
      data: { expectedUserId: USER_A },
    });

    expect(result).toEqual([toProgressRecord(row)]);

    expect(firstPage.eq).toHaveBeenCalledWith("user_id", USER_A);

    expect(lastPage.eq).toHaveBeenCalledWith("user_id", USER_A);

    expect(lastPage.gt).toHaveBeenCalledWith("problem_id", "two-sum");

    expect(firstPage.select).toHaveBeenCalledWith(PROGRESS_COLUMNS);
  });

  it("propagates failed RPC writes", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "Database unavailable" },
    });

    await expect(
      saveUserProgress({
        data: {
          expectedUserId: USER_A,
          operationId: OPERATION_ID,
          problemId: "two-sum",
          patch: { completed: true },
        },
      }),
    ).rejects.toThrow("Unable to save your progress.");
  });

  it("resets only the verified user's progress", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: null,
    });

    await expect(
      resetUserProgress({
        data: {
          expectedUserId: USER_A,
          operationId: OPERATION_ID,
        },
      }),
    ).resolves.toEqual({ success: true });

    expect(mocks.rpc).toHaveBeenCalledWith("apply_user_progress_operation", {
      p_expected_user_id: USER_A,
      p_operation_id: OPERATION_ID,
      p_kind: "reset",
      p_problem_id: null,
      p_patch: null,
    });
  });

  it("propagates failed resets", async () => {
    mocks.rpc.mockResolvedValue({
      error: { message: "Database unavailable" },
    });

    await expect(
      resetUserProgress({
        data: {
          expectedUserId: USER_A,
          operationId: OPERATION_ID,
        },
      }),
    ).rejects.toThrow("Unable to reset your progress.");
  });

  it("accepts a successful null response from a replayed patch", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: null,
    });

    await expect(
      saveUserProgress({
        data: {
          expectedUserId: USER_A,
          operationId: OPERATION_ID,
          problemId: "two-sum",
          patch: { completed: true },
        },
      }),
    ).resolves.toBeNull();
  });

  it("rejects invalid operation IDs", async () => {
    await expect(
      saveUserProgress({
        data: {
          expectedUserId: USER_A,
          operationId: "invalid-id",
          problemId: "two-sum",
          patch: { completed: true },
        },
      }),
    ).rejects.toThrow();

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects an unexpected problem ID in the RPC response", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        ...row,
        problem_id: "unexpected-problem",
      },
      error: null,
    });

    await expect(
      saveUserProgress({
        data: {
          expectedUserId: USER_A,
          operationId: OPERATION_ID,
          problemId: "two-sum",
          patch: { completed: true },
        },
      }),
    ).rejects.toThrow("Unexpected progress response.");
  });

  it("rejects timestamp offsets outside PostgreSQL limits", () => {
    const invalidTimestamps = [
      "2026-12-05T10:00:00+16:00",
      "2026-12-05T10:00:00-16:00",
      "2026-12-05T10:00:00+23:59",
    ];

    for (const timestamp of invalidTimestamps) {
      expect(
        progressPatchSchema.safeParse({
          completedAt: timestamp,
        }).success,
      ).toBe(false);

      expect(
        progressPatchSchema.safeParse({
          lastRevisedAt: timestamp,
        }).success,
      ).toBe(false);
    }
  });

  it("accepts timestamp offsets supported by PostgreSQL", () => {
    const validTimestamps = [
      "2026-12-05T10:00:00Z",
      "2026-12-05T10:00:00+05:30",
      "2026-12-05T10:00:00-08:00",
      "2026-12-05T10:00:00+15:59",
      "2026-12-05T10:00:00-15:59",
    ];

    for (const timestamp of validTimestamps) {
      expect(
        progressPatchSchema.safeParse({
          completedAt: timestamp,
          lastRevisedAt: timestamp,
        }).success,
      ).toBe(true);
    }
  });

  it("continues to accept nullable progress timestamps", () => {
    expect(
      progressPatchSchema.safeParse({
        completedAt: null,
        lastRevisedAt: null,
      }).success,
    ).toBe(true);
  });
});
