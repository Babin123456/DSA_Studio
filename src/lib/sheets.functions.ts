import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isAuthConfigured, supabaseKey, supabaseUrl } from "@/lib/auth/config";
import { authMiddleware } from "@/lib/auth/auth.middleware";
import {
  availableProblemIds,
  publishSheetSchema,
  saveSheetSchema,
  shareTokenSchema,
  sheetAlias,
  sheetContentSchema,
  sheetVersionSchema,
  type CopySheetResult,
  type SavedSheet,
  type SheetContent,
} from "@/lib/sheets";

const columns = "id, title, description, draft_content, updated_at, published_at";

interface SheetRow {
  id: string;
  title: string;
  description: string | null;
  draft_content: { problemIds?: string[] } | null;
  updated_at: string;
  published_at: string | null;
}

function toSheet(row: SheetRow): SavedSheet {
  const parsed = sheetContentSchema.safeParse({
    title: row.title,
    description: row.description ?? "",
    problemIds: row.draft_content?.problemIds ?? [],
  });
  if (!parsed.success) throw new Error("This sheet has an invalid format.");
  return { ...parsed.data, id: row.id, updatedAt: row.updated_at, publishedAt: row.published_at };
}

function hex(bytes: Uint8Array) {
  const digits = "0123456789abcdef";
  return Array.from(bytes, (byte) => digits[byte >> 4] + digits[byte & 15]).join("");
}

async function sha256(text: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

async function readSnapshot(client: SupabaseClient, token: string): Promise<SheetContent | null> {
  const { data, error } = await client.rpc("read_shared_sheet", { p_token: token });
  if (error) throw new Error("Unable to load the shared sheet.");
  const snapshot = sheetContentSchema.safeParse(data);
  return snapshot.success ? snapshot.data : null;
}

export const listSheets = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<SavedSheet[]> => {
    const { data, error } = await context.supabase
      .from("sheets")
      .select(columns)
      .eq("owner_id", context.user.id)
      .order("updated_at", { ascending: false });
    if (error) throw new Error("Unable to load your sheets.");
    return data.map(toSheet);
  });

export const saveSheet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(saveSheetSchema)
  .handler(async ({ context, data }): Promise<SavedSheet> => {
    const { id, updatedAt, title, description, problemIds } = data;
    const table = context.supabase.from("sheets");
    const draft = { title, description, draft_content: { problemIds } };
    const query =
      id && updatedAt
        ? table
            .update(draft)
            .eq("owner_id", context.user.id)
            .eq("id", id)
            .eq("updated_at", updatedAt)
        : table.insert({ ...draft, owner_id: context.user.id });
    const { data: row, error } = await query.select(columns).maybeSingle();
    if (error) throw new Error("Unable to save the draft.");
    if (!row)
      throw new Error("This draft changed in another tab. Reload to see the saved version.");
    return toSheet(row);
  });

export const publishSheet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(publishSheetSchema)
  .handler(
    async ({
      context,
      data,
    }): Promise<{ token: string; updatedAt: string; publishedAt: string }> => {
      const { data: sheet, error: loadError } = await context.supabase
        .from("sheets")
        .select("title")
        .eq("owner_id", context.user.id)
        .eq("id", data.id)
        .maybeSingle();
      if (loadError || !sheet) throw new Error("Unable to load the sheet.");
      const token = `${data.alias ?? sheetAlias(sheet.title)}-${hex(crypto.getRandomValues(new Uint8Array(24)))}`;
      const { data: stamp, error } = await context.supabase.rpc("publish_sheet_link", {
        p_sheet_id: data.id,
        p_expected_updated_at: data.updatedAt,
        p_token_hash: await sha256(token),
      });
      if (error)
        throw new Error("Unable to publish. Reload the draft and check that it has problems.");
      return { token, updatedAt: stamp, publishedAt: stamp };
    },
  );

export const revokeSheet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(sheetVersionSchema)
  .handler(async ({ context, data }): Promise<string> => {
    const { data: stamp, error } = await context.supabase.rpc("revoke_sheet_link", {
      p_sheet_id: data.id,
      p_expected_updated_at: data.updatedAt,
    });
    if (error) throw new Error("Unable to revoke the link. Reload the sheet and try again.");
    return stamp;
  });

export const deleteSheet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(sheetVersionSchema)
  .handler(async ({ context, data }): Promise<void> => {
    // Share links are removed with the sheet by their cascading foreign key.
    const { data: row, error } = await context.supabase
      .from("sheets")
      .delete()
      .eq("owner_id", context.user.id)
      .eq("id", data.id)
      .eq("updated_at", data.updatedAt)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Unable to delete the sheet. Try again.");
    if (!row)
      throw new Error(
        "This sheet changed or was already deleted. Reload to see your saved sheets.",
      );
  });

export const getSharedSheet = createServerFn({ method: "POST" })
  .validator(shareTokenSchema)
  .handler(async ({ data: token }): Promise<SheetContent | null> => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!isAuthConfigured) return null;
    const anonymous = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    return readSnapshot(anonymous, token);
  });

export const copySharedSheet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(shareTokenSchema)
  .handler(async ({ context, data: token }): Promise<CopySheetResult> => {
    const snapshot = await readSnapshot(context.supabase, token);
    if (!snapshot) return { status: "unavailable" };
    const problemIds = availableProblemIds(snapshot.problemIds);
    // Only this owner's copy of this link is skipped. Any other conflict is an error.
    const { data: created, error } = await context.supabase
      .from("sheets")
      .upsert(
        {
          owner_id: context.user.id,
          title: snapshot.title,
          description: snapshot.description,
          draft_content: { problemIds },
          copied_from_hash: await sha256(token),
        },
        { onConflict: "owner_id,copied_from_hash", ignoreDuplicates: true },
      )
      .select("id");
    if (error) throw new Error("Unable to copy this sheet. Try again.");
    if (!created.length) return { status: "exists" };
    return {
      status: "copied",
      omitted: new Set(snapshot.problemIds).size - problemIds.length,
    };
  });
