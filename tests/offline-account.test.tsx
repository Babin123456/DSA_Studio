import { stringToBase64URL } from "@supabase/ssr";
import { describe, expect, it } from "vitest";
import { readOfflineAccount } from "@/lib/auth/offline-account";

const project = "https://studio.supabase.co";
const id = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
const session = JSON.stringify({
  access_token: "test-access-token",
  refresh_token: "test-refresh-token",
  user: { id, email: "example@example.com" },
});
const encoded = `base64-${stringToBase64URL(session)}`;

describe("offline account cache selection", () => {
  it("recovers only the account ID from the current project's chunked session cookie", async () => {
    const chunks = `sb-studio-auth-token.0=${encoded.slice(0, 30)}; sb-studio-auth-token.1=${encoded.slice(30)}`;
    expect(await readOfflineAccount(chunks, project)).toEqual({
      id,
      email: null,
      name: null,
      username: null,
      avatarUrl: null,
    });
  });

  it.each([
    "",
    `sb-other-auth-token=${encoded}`,
    `sb-studio-auth-token.1=${encoded}`,
    "sb-studio-auth-token=base64-bad",
    `sb-studio-auth-token.0=${encoded.slice(0, 30)}`,
  ])("ignores empty, mismatched or unreadable cookie %s", async (cookie) => {
    expect(await readOfflineAccount(cookie, project)).toBeNull();
  });
});
