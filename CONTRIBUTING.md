# Contributing to DSA Studio

Thank you for contributing. By submitting a contribution for inclusion in DSA Studio, you confirm that the contribution is intended to be distributed under the project's licence:

- **Licence:** GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)
- **Copyright:** Contributors retain copyright in their contributions unless they enter a separate written agreement stating otherwise.
- **Rights:** You must have the right to submit the code, documentation, assets or other material you contribute.
- **Third-party material:** Contributions must not contain incompatible or unauthorised third-party code or assets. Preserve applicable third-party copyright and licence notices.
- **No license assignment:** DSA Studio does not require a Contributor Licence Agreement (CLA), copyright assignment or retroactive consent.

This policy applies prospectively to contributions submitted after it is published. It does not amend or revoke licences granted by the project or individual copyright holders for earlier releases or contributions.

## Table of Contents

- [Contribution Workflow](#contribution-workflow)
- [Before Getting Started](#before-getting-started)
- [Development](#development)
  - [Fork and Clone the Repository](#1-fork-and-clone-the-repository)
  - [Set Up the Development Environment](#2-set-up-the-development-environment)
  - [Useful Development Commands](#3-useful-development-commands)
  - [Run the Project Locally](#4-run-the-project-locally)
  - [Create a New Branch](#5-create-a-new-branch)
  - [Implement Your Changes](#6-implement-your-changes)
  - [Commit and Push Your Changes](#7-commit-and-push-your-changes)
  - [Open a Pull Request](#8-open-a-pull-request)
  - [Pull Request Checklist](#pull-request-checklist)
  - [Code Review and Merge](#9-code-review-and-merge)
- [Adding New Problems](#adding-new-problems)
- [Adding Visualization Lessons](#adding-visualization-lessons)
- [Before Submitting](#before-submitting)
- [Thank You](#thank-you)

## Contribution Workflow

```text
Fork Repository
      ↓
Clone Your Fork
      ↓
Install Dependencies
      ↓
Create a Branch
      ↓
Make Your Changes
      ↓
Test Your Changes
      ↓
Commit & Push
      ↓
Open a Pull Request
      ↓
Code Review & Merge
```

## Before Getting Started

Before picking up an issue, please make sure to follow these guidelines:

- Use a supported Node.js version (`>=22.12.0`), as specified in the `package.json` file. Node.js `22.12+` is recommended to match the project's CI environment.
- Check the existing issues to ensure that the same problem or feature hasn't already been reported.
- Go through the project documentation to understand its structure and contribution guidelines.
- If the maintainers require it, wait for the issue to be assigned to you before starting work.
- Create a separate Pull Request for each issue. Avoid combining multiple issues into a single PR.
- Keep every Pull Request focused on one specific feature or bug fix.
- For major features or changes to the project architecture, open an issue first and discuss your proposal with the maintainers before implementation.
- The `main` branch is synced with Lovable. Keep `main` in a working and buildable state at all times. Ensure your changes pass the required checks and build successfully before submitting a Pull Request.

## Development

### 1. Fork and Clone the Repository

Fork the repository using the **Fork** button on GitHub.

Clone your fork to your local machine:

```bash
git clone https://github.com/<your-username>/<repository>.git
cd <repository>
```

### 2. Set Up the Development Environment

Make sure you have a supported Node.js version installed (`>=22.12.0`). Node.js `22.12+` is recommended to match the project's CI environment.

If Node.js is not installed, download it from [nodejs.org](https://nodejs.org/en/download).

Install project dependencies using `npm ci` to ensure a clean, reproducible installation based on the existing lockfile without modifying it.

```bash
npm ci
```

### 3. Useful Development Commands

| Command            | Description                                            |
| :----------------- | :----------------------------------------------------- |
| `npm ci`           | Install project dependencies using the lockfile        |
| `npm test`         | Run automated tests                                    |
| `npm run lint`     | Check code quality and formatting                      |
| `npm run format`   | Format the codebase                                    |
| `npx tsc --noEmit` | Check TypeScript types without generating output files |
| `npm run build`    | Create a production build                              |
| `npm run dev`      | Start the development server                           |

For analytics work in a fork, use the [offline fixture bundle and import command](docs/analytics/fixtures/README.md).

### 4. Run the Project Locally

Start the development server:

```bash
npm run dev
```

Open the local URL displayed in your terminal to explore the project and test its UI, UX, features, and functionality.

### 5. Create a New Branch

To claim an open issue, include the word `claim` in a new comment, such as `/claim` or `I'd like to claim this issue.` GitHub will add your account to the issue's assignees.

Create a separate branch for your changes:

```bash
git checkout -b fix/description-of-your-issue
```

Choose a prefix based on the type of contribution:

| Prefix      | Purpose                | Example                     |
| :---------- | :--------------------- | :-------------------------- |
| `feat/`     | New features           | `feat/user-authentication`  |
| `fix/`      | Bug fixes              | `fix/navbar-responsiveness` |
| `docs/`     | Documentation changes  | `docs/update-contributing`  |
| `style/`    | UI and styling changes | `style/improve-search-bar`  |
| `refactor/` | Code improvements      | `refactor/api-structure`    |

### 6. Implement Your Changes

Make the necessary changes directly in the codebase. Feel free to experiment, run the application locally, and verify your changes in the browser.

Follow these guidelines:

- Follow the existing code structure and conventions.
- Write readable and maintainable code.
- Avoid unnecessary modifications.
- Ensure responsiveness across different screen sizes.
- Test your changes locally.
- Avoid introducing breaking changes.

### 7. Commit and Push Your Changes

Stage and commit your changes with a descriptive commit message:

```bash
git add .
git commit -m "fix: improve navbar responsiveness"
```

Push your branch to your fork:

```bash
git push origin your-branch-name
```

### 8. Open a Pull Request

Submit a Pull Request to the original repository by following these guidelines:

- Open a Pull Request against the original repository.
- Provide a descriptive PR title.
- Explain what changes you made and why.
- Link the related issue using `Closes #issue-number`.
- Include screenshots or recordings for UI changes.
- Respond to review comments and make requested changes.

#### Pull Request Checklist

Before submitting your PR, make sure:

- [ ] My changes address the intended issue.
- [ ] I have tested my changes locally.
- [ ] My code follows the existing project conventions.
- [ ] I have not introduced unnecessary changes.
- [ ] My changes do not introduce new errors or warnings.
- [ ] I have included screenshots for UI changes, where applicable.
- [ ] I have linked the relevant issue.

### Contributor PR CI and fork approvals

The `CI` workflow runs **Build & Test**, **Docker Smoke Test**, **Database Tests**, and **Security & Automation** for contributor pull requests. **Application CI Readiness** summarizes those results and fails if any of the four does not succeed.

For fork PRs, GitHub can require a maintainer to approve Actions runs. **A new commit can require a new approval and a new successful run**; green checks on an older commit are not enough. Maintainers must inspect the exact head SHA and any workflow, dependency, Docker or script changes before authorizing untrusted code. Never expose production secrets or write-scoped credentials to contributor runs.

See the [maintainer CI and fork-approval runbook](docs/contributor-pr-ci.md) for pending, missing, skipped and failing checks, safe retries, and the merge-readiness checklist.

### 9. Code Review and Merge

Wait for the maintainers to review your Pull Request. Make any additional changes requested during the review process and ensure that all required checks pass before your contribution is merged.

## Adding New Problems

1. **Fork the repository** on GitHub.
2. **Clone your fork** locally:
   ```bash
   git clone https://github.com/YOUR_USERNAME/DSA_Studio.git
   cd DSA_Studio
   ```
3. **Edit the problem catalogs** in `src/data/problems.ts` or `src/data/dsa-topics.ts`:
   ```typescript
   p(
     "unique-problem-slug",
     "Problem Title",
     "https://leetcode.com/problems/your-problem-slug/",
     "LeetCode", // or "GFG" / "CSES" / "AtCoder"
     "Medium", // "Easy" | "Medium" | "Hard"
   );
   ```
4. **Test your changes** locally:
   ```bash
   npm run build
   npm run lint
   ```
5. **Commit and push** to your fork:
   ```bash
   git checkout -b feat/add-topic-problems
   git add src/data
   git commit -m "feat: add [Problem Name] to [Topic]"
   git push origin feat/add-topic-problems
   ```
6. **Open a Pull Request** to the `main` branch of `https://github.com/KanishJebaMathewM/DSA_Studio`.

> 💡 **Tip:** Have questions or want to discuss an idea before opening a PR? Join our [Discord community](https://discord.gg/7MhyE48Au) and talk directly with the maintainers and contributors!

## Adding Visualization Lessons

Follow the [visualization lesson recipe](docs/visualization-lessons.md) to add a trace, register it under a topic, and verify the lesson.

### Visualization Lab browser smoke test

Install the project dependencies and Chromium, then start the app in guest mode:

```bash
npm ci
npx playwright install chromium
VITE_SUPABASE_URL= VITE_SUPABASE_PUBLISHABLE_KEY= npm run dev -- --port 3000 --strictPort
```

In a second terminal, run `npm run test:browser -- visualization-lab.spec.ts`. The shared Playwright configuration tests desktop and mobile guests against the app on port 3000. It checks topic filters, lesson playback, and invalid and valid custom input. Set `PLAYWRIGHT_BASE_URL` to run against another guest server. On Linux, use `npx playwright install --with-deps chromium` if Chromium's system dependencies are missing.

## Before Submitting

- Review the [GNU AGPL v3.0 licence](LICENSE).
- Make sure added dependencies are compatible with AGPL-3.0-only and preserve their own licence metadata and notices.
- Do not include copied code or assets unless you have verified that their licence permits inclusion and that all required notices are preserved.
- Keep changes focused and avoid unrelated application changes.

## Thank You

Thank you for taking the time to contribute to **DSA_Studio**.

Your contributions help make this repository a better place for learning, experimentation, and collaboration.

Happy Coding! 🚀
