import { z } from "zod";
import { MAX_WHITEBOARD_LENGTH, whiteboardSchema as whiteboardDocumentSchema } from "../whiteboard";

const problemIdSchema = z
  .string()
  .refine((value) => value.trim().length > 0 && isValidPostgresText(value), "Invalid problem ID.");
const timestampSchema = z.iso
  .datetime({ offset: true })
  .refine((value) => {
    const offset = /[+-](\d{2}):\d{2}$/.exec(value);

    return offset === null || Number(offset[1]) <= 15;
  }, "Timestamp timezone offset exceeds PostgreSQL limits.")
  .nullable();

function isValidPostgresText(value: string): boolean {
  if (value.includes("\0")) {
    return false;
  }

  for (const character of value) {
    const codeUnit = character.charCodeAt(0);

    if (character.length === 1 && codeUnit >= 0xd800 && codeUnit <= 0xdfff) {
      return false;
    }
  }

  return true;
}

const notesSchema = z.string().refine(isValidPostgresText, "Notes contain an invalid character.");
const whiteboardTextSchema = z
  .string()
  .max(MAX_WHITEBOARD_LENGTH)
  .refine(isValidPostgresText, "Whiteboard contains an invalid character.")
  .refine((value) => {
    if (value === "") return true;
    try {
      return whiteboardDocumentSchema.safeParse(JSON.parse(value)).success;
    } catch {
      return false;
    }
  }, "Invalid whiteboard data.");

const progressPatchFields = {
  completed: z.boolean().optional(),
  bookmarked: z.boolean().optional(),
  needsRevision: z.boolean().optional(),
  notes: notesSchema.optional(),
  completedAt: timestampSchema.optional(),
  lastRevisedAt: timestampSchema.optional(),
};

function hasPatchValues(patch: object): boolean {
  return Object.values(patch).some((value) => value !== undefined);
}

export const progressSessionSchema = z.strictObject({
  expectedUserId: z.uuid(),
});

export const saveWhiteboardSchema = z.strictObject({
  expectedUserId: z.uuid(),
  problemId: problemIdSchema,
  whiteboard: whiteboardTextSchema,
});

export const progressPatchSchema = z
  .strictObject({
    ...progressPatchFields,
    whiteboard: whiteboardTextSchema.optional(),
  })
  .refine(hasPatchValues, "At least one progress field is required.");

export const saveProgressSchema = z.strictObject({
  expectedUserId: z.uuid(),

  problemId: problemIdSchema,

  patch: progressPatchSchema,
});

export type ProgressSessionInput = z.infer<typeof progressSessionSchema>;

export type SaveProgressInput = z.infer<typeof saveProgressSchema>;
export const saveProgressMutationSchema = saveProgressSchema.extend({
  patch: z
    .strictObject(progressPatchFields)
    .refine(hasPatchValues, "At least one progress field is required."),
  operationId: z.uuid(),
});

export const resetProgressMutationSchema = progressSessionSchema.extend({
  operationId: z.uuid(),
});
