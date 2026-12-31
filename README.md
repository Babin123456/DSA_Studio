<p align="center">
  <img src="public/favicon.png" alt="DSA Studio logo" width="104" height="104">
</p>

<h1 align="center">DSA Studio</h1>

<p align="center">Learn algorithms step by step, practice the pattern, and keep a record of what you solve.</p>

<p align="center">
  <a href="https://dsa-studio-nine.vercel.app/">Open the app</a> ·
  <a href="#watch-the-demos">Watch the demos</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#contributing">Contribute</a>
</p>

**835 curated problems · 29 interactive lessons · 23 topics**

## Watch the demos

Two quick tours recorded in the app with sample guest progress. The previews loop silently. Select one to open the full captioned MP4.

| Explore the Visualization Lab                                                                                                                                                                                    | From practice to revision                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![Animated preview of the Binary Search lesson. The midpoint and highlighted pseudocode change at each step.](docs/assets/readme/visualization-lab-preview.gif)](docs/assets/readme/visualization-lab-tour.mp4) | [![Animated preview of marking a problem solved, bookmarking it, and flagging it for revision.](docs/assets/readme/practice-workflow-preview.gif)](docs/assets/readme/practice-workflow-tour.mp4) |
| **37 seconds** · Trace Binary Search with your own input, compare Big-O growth rates, and rotate the BFS scene. [Watch the full demo](docs/assets/readme/visualization-lab-tour.mp4)                             | **41 seconds** · Find a problem, log a solve, save notes, and finish a revision session. [Watch the full demo](docs/assets/readme/practice-workflow-tour.mp4)                                     |

## What you can do

| Start here                                                             | What it does                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Visualization Lab](https://dsa-studio-nine.vercel.app/visualizations) | Step through an algorithm, inspect its live state, try a custom input, and open a related practice topic. Guided lessons highlight pseudocode. Selected lessons have an interactive 3D view.                                         |
| [Problem Library](https://dsa-studio-nine.vercel.app/problems)         | Search and share problem filters by topic, difficulty, platform, and status. Each problem has an auto-saved whiteboard. Problems link to their original judges, including LeetCode, GeeksforGeeks, CSES, and AtCoder.                |
| [Study Sessions](https://dsa-studio-nine.vercel.app/study)             | Build a short practice queue, set a focus timer, and work through new or flagged problems. The dashboard tracks your weekly goal.                                                                                                    |
| [Notes and revision](https://dsa-studio-nine.vercel.app/notes)         | Keep approaches alongside problems. Use bookmarks to find them again and the revision queue to revisit what needs work. Export a local backup from the personal workspace and restore notes, blackboards, and attachments as copies. |
| [My Sheets](https://dsa-studio-nine.vercel.app/sheets)                 | Sign in to save and reorder personal problem lists, practice them in order, publish a revocable unlisted snapshot, and delete sheets you no longer need.                                                                             |

Try [Binary Search](https://dsa-studio-nine.vercel.app/visualizations/binary-search) to see how a candidate range shrinks, or [Fenwick Tree Prefix Query](https://dsa-studio-nine.vercel.app/visualizations/fenwick-prefix-query) to see how disjoint ranges add up. Open workspace search with `Ctrl/Cmd + K` and use the arrow keys when the visualization player has focus.

## Run locally

Use **Node.js 22.12 or newer** and npm. Guest practice and the Lab run without a Supabase project.

```bash
git clone https://github.com/KanishJebaMathewM/DSA_Studio.git
cd DSA_Studio
npm ci
npm run dev
```

Open the URL printed by Vite. Go to `/visualizations/binary-search?step=2` for a guided example or `/problems?difficulty=Easy` to browse practice problems.

| Command            | Purpose                                                               |
| ------------------ | --------------------------------------------------------------------- |
| `npm test`         | Run the progress, visualization, and authentication regression suites |
| `npx tsc --noEmit` | Check TypeScript                                                      |
| `npm run lint`     | Run ESLint                                                            |
| `npm run build`    | Build the client and Nitro server bundle                              |

## Architecture

DSA Studio uses React and TypeScript on TanStack Start. Vite builds the app, and Tailwind CSS and Radix UI provide the interface. The catalog and visualization engines are part of the checkout, so the core learning flows run in guest mode.

```mermaid
flowchart TB
    UI["React workspace · TanStack Start"]
    Catalog["TypeScript catalog<br/>Topics and problem links"]
    Trace["Visualization engines<br/>Validated input and deterministic steps"]
    Player["Lesson player<br/>Playback, pseudocode, and 2D or 3D views"]
    Progress["Progress repository"]
    Guest["Guest<br/>Browser localStorage"]
    Sync["Signed-in browser<br/>Account cache and offline queue"]
    Server["TanStack server functions<br/>Session and input validation"]
    Auth["Supabase Auth<br/>GitHub OAuth"]
    DB[("Supabase Postgres<br/>Progress, profiles, sheets, and share links")]
    Share["Unlisted sheet route<br/>Token-scoped published snapshot"]

    UI --> Catalog
    UI --> Trace --> Player
    UI --> Progress
    Progress --> Guest
    Progress --> Sync --> Server
    UI -->|Profiles and sheets| Server
    Server --> Auth
    Server -->|Account-scoped operations and RLS| DB
    Share --> DB
```

- **Learning runs in the browser.** Step generators produce snapshots that the player can seek or replay. Problem links open at the original judge.
- **Guests keep progress in their browser.** Signed-in users get account-scoped sync, with pending edits retried after reconnecting. First sign-in copies this browser’s guest progress when the account has no saved progress. See the [progress sync guide](docs/progress-sync.md) for details.
- **Published sheets are snapshots.** People with the exact unlisted link can read the published version. Later draft edits stay private until republished.

| Where to look                                                                  | What lives there                                            |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| [`src/data/`](src/data/)                                                       | Topic order, problem metadata, and practice placements      |
| [`src/lib/visualizations/`](src/lib/visualizations/)                           | Lesson registry, input parsers, and step generators         |
| [`src/routes/`](src/routes/README.md) and [`src/components/`](src/components/) | Pages, shared UI, and the visualization player              |
| [`src/lib/progress/`](src/lib/progress/) and [`supabase/`](supabase/)          | Progress sync, database migrations, and access-policy tests |

## Optional cloud setup and deployment

1. Copy [`.env.example`](.env.example) to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. In your Supabase project, enable the GitHub OAuth provider and use `https://<project-ref>.supabase.co/auth/v1/callback` as the GitHub OAuth app’s callback.
3. Set the Supabase Site URL and allow your app’s `/auth/callback` URLs. Include a query-compatible entry such as `http://localhost:8080/auth/callback?**` using your actual development port.
4. [Apply and verify the database migrations](docs/database.md#apply-migrations-to-a-hosted-project). Use the [local Supabase setup](docs/database.md#local-development) when developing database changes.

Keep private credentials in the provider or deployment settings. The public demo runs on Vercel. Deploy the server output and client assets together so SSR and authentication callbacks work. The default local production build also emits a Cloudflare Worker configuration under `.output/server/`.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), then pick an [open issue](https://github.com/KanishJebaMathewM/DSA_Studio/issues) or a [good first issue](https://github.com/KanishJebaMathewM/DSA_Studio/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). For a new visualization, start with the [registry and generators](src/lib/visualizations/) and add tests for input validation and the resulting step sequence. For a data change, use the [catalog contribution instructions](CONTRIBUTING.md#adding-new-problems).

Discuss ideas in the [Discord community](https://discord.gg/7MhyE48Au). Thanks to everyone who has contributed to the [project](https://github.com/KanishJebaMathewM/DSA_Studio/graphs/contributors).

## License

DSA Studio is licensed under the [GNU Affero General Public License v3.0 only](LICENSE). Earlier releases distributed under the [MIT license](LICENSE-MIT) retain those permissions. Third-party assets retain their applicable licenses.

If you run a modified version over a network, Section 13 requires offering users the corresponding source. Set `VITE_SOURCE_URL` to the public location of that source.

## 👥 Contributors

A huge thank you to everyone contributing to DSA Studio! ❤️

[![DSA Studio contributors](https://contrib.rocks/image?repo=KanishJebaMathewM/DSA_Studio&max=500)](https://github.com/KanishJebaMathewM/DSA_Studio/graphs/contributors)

---
