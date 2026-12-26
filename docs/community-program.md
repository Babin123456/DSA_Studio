# DSA Studio community program

Share `/apply` to invite people to either track. GitHub sign-in verifies the username entered in the application. A successful submission activates the role badge immediately. Members can join both tracks with the same account and referral link. `/leaderboard` requires program membership and shows GitHub usernames, badges, and scores. Application names and answers are private to the program database.

| Activity                                              | Points | Credit              |
| ----------------------------------------------------- | -----: | ------------------- |
| Merged pull request                                   |     10 | Pull request author |
| Issue closed as completed                             |      3 | Issue author        |
| First-time program enrollment through a referral link |      5 | Referring member    |

GitHub scoring includes existing and new activity in the upstream DSA Studio repository. Each repository item counts once. The referral is saved when the invitee first joins, even if they apply for the other role later. Opening a link or signing in alone earns zero points.

## Maintainer setup

1. Use the same GitHub OAuth provider and Supabase project as the existing Studio sign-in.
2. After the branch is merged, run **Sync community leaderboard** on `main` with **Apply the community program schema before syncing** checked. This stages the specific community migration alongside the applied remote history and publishes the first score snapshot. The workflow uses the existing `SUPABASE_DB_URL`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` Actions secrets.
3. Open `/apply` with a GitHub account, submit an application, and verify the referral link and member leaderboard. Test the referral with a second verified account that has yet to join.

The workflow is scheduled twice an hour on GitHub. It publishes a new snapshot only after it can read the entire GitHub result. A failed run leaves the previous snapshot and its timestamp available. Monitor that timestamp and the workflow in Actions. Referrals update in the database at enrollment and appear when the leaderboard refreshes.

## Development from a fork

With local Supabase, apply the migrations and run `supabase test db` to check referral attribution, role filters, permissions, and score replacement. The production leaderboard workflow runs only against the upstream repository. The [analytics fixture guide](analytics/fixtures/README.md) covers offline analytics work.
