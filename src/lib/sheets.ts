import { z } from "zod";
import { ALL_PLACEMENTS } from "@/data/problems";

export const MAX_SHEET_PROBLEMS = 80;
const catalogIds = new Set(ALL_PLACEMENTS.map(({ problemId }) => problemId));
const problemIdsSchema = z.array(z.string().min(1).max(128)).max(MAX_SHEET_PROBLEMS);

export const sheetContentSchema = z.object({
  title: z.string().trim().min(1, "Give the sheet a title.").max(80),
  description: z.string().trim().max(600),
  problemIds: problemIdsSchema,
});

export function availableProblemIds(ids: string[]) {
  return [...new Set(ids)].filter((id) => catalogIds.has(id));
}

export type CopySheetResult =
  { status: "copied"; omitted: number } | { status: "exists" } | { status: "unavailable" };

export const saveSheetSchema = sheetContentSchema
  .extend({
    id: z.uuid().optional(),
    updatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine(
    ({ id, updatedAt }) => Boolean(id) === Boolean(updatedAt),
    "Reload this sheet before saving.",
  )
  .refine(
    ({ problemIds }) => problemIds.every((id) => catalogIds.has(id)),
    "One or more problems are no longer in the catalog.",
  )
  .transform((input) => ({ ...input, problemIds: [...new Set(input.problemIds)] }));

export const sheetVersionSchema = z.object({
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
});

export const shareTokenSchema = z
  .string()
  .max(96)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{48}$/);
export const publishSheetSchema = sheetVersionSchema.extend({
  alias: z
    .string()
    .trim()
    .max(40)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and hyphens.")
    .optional(),
});

export type SheetContent = z.infer<typeof sheetContentSchema>;
export type SavedSheet = SheetContent & {
  id: string;
  updatedAt: string;
  publishedAt: string | null;
};

export function sheetAlias(title: string) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+/, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "sheet"
  );
}
