import { z } from "zod";

export const MAX_WHITEBOARD_LENGTH = 250_000;

const pointSchema = z.tuple([
  z.number().int().min(0).max(10_000),
  z.number().int().min(0).max(10_000),
]);

const strokeSchema = z.strictObject({
  tool: z.enum(["pen", "eraser"]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  size: z.number().min(1).max(20),
  points: z.array(pointSchema).min(1).max(1_000),
});

export const whiteboardSchema = z.array(strokeSchema).max(100);

export type WhiteboardPoint = z.infer<typeof pointSchema>;
export type WhiteboardStroke = z.infer<typeof strokeSchema>;

export function parseWhiteboard(value: string): WhiteboardStroke[] | null {
  if (value === "") return [];
  if (value.length > MAX_WHITEBOARD_LENGTH) return null;

  try {
    const parsed: unknown = JSON.parse(value);
    const result = whiteboardSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function serializeWhiteboard(strokes: WhiteboardStroke[]): string | null {
  const result = whiteboardSchema.safeParse(strokes);
  if (!result.success) return null;

  const serialized = JSON.stringify(result.data);
  return serialized.length <= MAX_WHITEBOARD_LENGTH ? serialized : null;
}
