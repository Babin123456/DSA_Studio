# Google OAuth & Supabase Auth Rollout Guide

## 1. Google Cloud Console Configuration
- Create an OAuth 2.0 Client ID (Web application) in Google Cloud Console.
- Add the Supabase Auth callback URI to **Authorized redirect URIs**:
  `https://<project-ref>.supabase.co/auth/v1/callback`
- Configure the OAuth consent screen with app name, support email, and verified domain.

## 2. Supabase Auth Configuration
- Enable the **Google** provider in Supabase Dashboard -> Authentication -> Providers.
- Paste the Google Client ID and Client Secret (never commit credentials to the repository).
- Ensure **Redirect URLs** include staging and production Studio `/auth/callback` routes.

## 3. Feature Flag & Identity Linking
- `VITE_GOOGLE_AUTH_ENABLED` controls the Google sign-in button in `src/components/auth/OAuthSignInButtons.tsx` (enabled unless explicitly set to `"false"`).
- Verify in staging: Google sign-in, safe return to original `redirectTo`, profile initialization, sign-out, cancellation, and GitHub identity linking.
