import {
  getUserProgress,
  saveUserProgress,
  saveUserWhiteboard,
  resetUserProgress,
} from "./progress.functions";

import type { ProgressTransport } from "./cloud-repository";

export const supabaseProgressTransport: ProgressTransport = {
  async load(userId) {
    return getUserProgress({
      data: {
        expectedUserId: userId,
      },
    });
  },

  async save(operation) {
    const { whiteboard, ...progressPatch } = operation.patch;
    if (whiteboard !== undefined) {
      const boardRecord = await saveUserWhiteboard({
        data: {
          expectedUserId: operation.expectedUserId,
          problemId: operation.problemId,
          whiteboard,
        },
      });

      if (Object.keys(progressPatch).length === 0) return boardRecord;
    }

    return saveUserProgress({
      data: {
        expectedUserId: operation.expectedUserId,

        operationId: operation.id,

        problemId: operation.problemId,

        patch: progressPatch,
      },
    });
  },

  async reset(operation) {
    await resetUserProgress({
      data: {
        expectedUserId: operation.expectedUserId,

        operationId: operation.id,
      },
    });
  },
};
