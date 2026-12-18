import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "../auth/auth.middleware";

import {
  progressSessionSchema,
  saveProgressMutationSchema,
  resetProgressMutationSchema,
  saveWhiteboardSchema,
} from "./progress.schemas";

import {
  assertExpectedUser,
  PROGRESS_COLUMNS,
  toDatabasePatch,
  toProgressRecord,
  type ProgressRecord,
} from "./progress.types";

const PAGE_SIZE = 200;

const PROGRESS_RPC = "apply_user_progress_operation";
const WHITEBOARD_RPC = "save_user_progress_whiteboard";

export const saveUserWhiteboard = createServerFn({
  method: "POST",
})
  .middleware([authMiddleware])
  .validator(saveWhiteboardSchema)
  .handler(async ({ context, data }): Promise<ProgressRecord> => {
    const { user, supabase } = context;

    assertExpectedUser(user.id, data.expectedUserId);

    const { data: row, error } = await supabase.rpc(WHITEBOARD_RPC, {
      p_expected_user_id: user.id,
      p_problem_id: data.problemId,
      p_whiteboard: data.whiteboard,
    });

    if (error) {
      throw new Error("Unable to save your whiteboard.");
    }

    if (!row || row.problem_id !== data.problemId) {
      throw new Error("Unexpected whiteboard response.");
    }

    return toProgressRecord(row);
  });

/**
 * Load all progress belonging to the verified user.
 */
export const getUserProgress = createServerFn({
  method: "GET",
})
  .middleware([authMiddleware])
  .validator(progressSessionSchema)
  .handler(async ({ context, data }) => {
    const { user, supabase } = context;

    assertExpectedUser(user.id, data.expectedUserId);

    const records: ProgressRecord[] = [];

    let cursor: string | undefined;

    while (true) {
      let query = supabase
        .from("user_progress")
        .select(PROGRESS_COLUMNS)
        .eq("user_id", user.id)
        .order("problem_id", { ascending: true })
        .limit(PAGE_SIZE);

      if (cursor !== undefined) {
        query = query.gt("problem_id", cursor);
      }

      const { data: rows, error } = await query;

      if (error) {
        console.error("[Progress Server] Failed to load progress:", {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        });

        throw new Error("Unable to load your progress.");
      }

      if (!rows) {
        throw new Error("No progress response received.");
      }

      if (rows.length === 0) {
        break;
      }

      for (const row of rows) {
        records.push(toProgressRecord(row));
      }

      cursor = rows[rows.length - 1].problem_id;
    }

    return records;
  });

/**
 * Apply a progress patch atomically.
 *
 * Retrying the same operation ID must not
 * repeat its database mutation.
 */
export const saveUserProgress = createServerFn({
  method: "POST",
})
  .middleware([authMiddleware])
  .validator(saveProgressMutationSchema)
  .handler(async ({ context, data }): Promise<ProgressRecord | null> => {
    const { user, supabase } = context;

    assertExpectedUser(user.id, data.expectedUserId);

    const { data: row, error } = await supabase.rpc(PROGRESS_RPC, {
      p_expected_user_id: user.id,
      p_operation_id: data.operationId,
      p_kind: "patch",
      p_problem_id: data.problemId,
      p_patch: toDatabasePatch(data.patch),
    });

    if (error) {
      throw new Error("Unable to save your progress.");
    }

    // A previously applied operation may be
    // retried after a later reset removed its row.
    // Null is a valid successful response.
    if (row === null) {
      return null;
    }

    if (row.problem_id !== data.problemId) {
      throw new Error("Unexpected progress response.");
    }

    return toProgressRecord(row);
  });

/**
 * Reset only the authenticated user's progress.
 *
 * Duplicate reset requests are safely ignored
 * by the database operation ledger.
 */
export const resetUserProgress = createServerFn({
  method: "POST",
})
  .middleware([authMiddleware])
  .validator(resetProgressMutationSchema)
  .handler(async ({ context, data }) => {
    const { user, supabase } = context;

    assertExpectedUser(user.id, data.expectedUserId);

    const { error } = await supabase.rpc(PROGRESS_RPC, {
      p_expected_user_id: user.id,
      p_operation_id: data.operationId,
      p_kind: "reset",
      p_problem_id: null,
      p_patch: null,
    });

    if (error) {
      throw new Error("Unable to reset your progress.");
    }

    return { success: true };
  });
