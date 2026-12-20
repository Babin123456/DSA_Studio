import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScript } from "./load-typescript.mjs";

const { initializeProfile } = await loadTypeScript("../src/lib/auth/profile.server.ts");

const user = {
  id: "test-user-id",
  user_metadata: {
    user_name: "testuser",
    full_name: "Test User",
    avatar_url: "https://example.com/avatar.png",
  },
};

function createMockSupabase() {
  const profiles = new Map();

  const supabase = {
    from(table) {
      assert.equal(table, "profiles");

      return {
        async upsert(profile, options) {
          assert.equal(options.onConflict, "id");
          assert.equal(options.ignoreDuplicates, true);

          if (!profiles.has(profile.id)) {
            profiles.set(profile.id, { ...profile });
          }

          return { error: null };
        },
      };
    },
  };

  return { supabase, profiles };
}

test("first login initializes a profile", async () => {
  const { supabase, profiles } = createMockSupabase();

  await initializeProfile(supabase, user);

  assert.equal(profiles.size, 1);
  assert.equal(profiles.get(user.id).username, "testuser");
});

test("repeated login does not create duplicate profiles", async () => {
  const { supabase, profiles } = createMockSupabase();

  await initializeProfile(supabase, user);
  await initializeProfile(supabase, user);

  assert.equal(profiles.size, 1);
});

test("customized profile information is preserved", async () => {
  const { supabase, profiles } = createMockSupabase();

  await initializeProfile(supabase, user);

  profiles.get(user.id).display_name = "Custom Name";

  await initializeProfile(supabase, user);

  assert.equal(profiles.get(user.id).display_name, "Custom Name");
});

test("handles missing GitHub metadata", async () => {
  const { supabase, profiles } = createMockSupabase();

  await initializeProfile(supabase, {
    id: "another-user",
    user_metadata: {},
  });

  assert.equal(profiles.get("another-user").username, null);
});

test("rejects failed profile initialization", async () => {
  const supabase = {
    from() {
      return {
        async upsert() {
          return {
            error: {
              code: "42501",
              message: "Permission denied",
            },
          };
        },
      };
    },
  };

  await assert.rejects(
    () => initializeProfile(supabase, user),
    /Unable to initialize user profile/,
  );
});

test("Google metadata creates a profile without a GitHub handle", async () => {
  const { supabase, profiles } = createMockSupabase();
  await initializeProfile(supabase, {
    id: "google-user",
    user_metadata: { name: "Ada", picture: "https://example.org/ada.jpg" },
  });
  const profile = profiles.get("google-user");
  assert.equal(profile.username, null);
  assert.equal(profile.display_name, "Ada");
  assert.equal(profile.avatar_url, "https://example.org/ada.jpg");
});
