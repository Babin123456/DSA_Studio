import { getUserProgress, saveUserProgress, resetUserProgress } from "./progress.functions";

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
    return saveUserProgress({
      data: {
        expectedUserId: operation.expectedUserId,

        operationId: operation.id,

        problemId: operation.problemId,

        patch: operation.patch,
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
