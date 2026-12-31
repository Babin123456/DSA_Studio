# DSA Studio community program

Share `/apply` to invite people to either track. GitHub sign-in verifies the account used to apply. A successful submission activates the role badge immediately. Members can join both tracks with the same account and referral link. Anyone can view public GitHub usernames, badges, and aggregate scores at `/leaderboard`. Application names, answers, account IDs, and referral codes stay private.

| Activity                                              | Points | Credit              |
| ----------------------------------------------------- | -----: | ------------------- |
| Merged pull request                                   |     10 | Pull request author |
| Issue closed as completed                             |      3 | Issue author        |
| First-time program enrollment through a referral link |      5 | Referring member    |

GitHub scoring includes existing and new activity in the upstream DSA Studio repository. Each repository item counts once. The sync adds eligible GitHub contributors to the leaderboard before they join DSA Studio. A contributor can sign in from either program route using the GitHub account that earned the points. The program matches GitHub’s numeric account ID, activates the contributor badge, and issues a referral link on the same Studio account. A scored profile carries only public GitHub information until it is claimed.

Earned badges are available on the application page and Studio profile. Public badge links verify the role and display the member?s program score. Members can share these links on LinkedIn or download the badge artwork.

Use `/apply` for ambassador enrollment or to apply as a contributor before earning GitHub points. For applications, the referral is saved when the invitee first joins by applying or claiming an earned badge. Joining a second role keeps the original referral.

## Maintainer setup

1. Use the same GitHub OAuth provider and Supabase project as the existing Studio sign-in. Enable [manual identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking#manual-linking-beta) in the hosted project's Auth settings so members who signed in with Google can connect GitHub to their current account.
2. When the workflow or community schema changes on `main`, **Sync community leaderboard** applies any pending program migrations and refreshes historical scores. To retry manually, run it on `main` with **Apply pending community and progress migrations before syncing** checked. The workflow uses the existing `SUPABASE_DB_URL`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` Actions secrets.
3. Sign in at `/leaderboard` using a GitHub account with an eligible contribution. Check its existing points, contributor badge, and referral link. Use a verified account without scored activity to check the new-application flow.

The workflow is scheduled twice an hour on GitHub. It publishes a new snapshot only after it can read the entire GitHub result. A failed run leaves the previous snapshot and its timestamp available. Monitor that timestamp and the workflow in Actions. Referrals update in the database at enrollment and appear when the leaderboard refreshes.

## Development from a fork

With local Supabase, apply the migrations and run `supabase test db` to check referral attribution, role filters, permissions, and score replacement. The production leaderboard workflow runs only against the upstream repository. The [analytics fixture guide](analytics/fixtures/README.md) covers offline analytics work.
