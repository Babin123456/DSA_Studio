# Contributor pull-request CI: maintainer runbook

Related: [#175](https://github.com/KanishJebaMathewM/DSA_Studio/issues/175).

This procedure applies to contributor pull requests from forks **and to every new commit pushed to a PR**. The `CI` workflow lives in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) and runs on `pull_request` (`opened`, `synchronize`, `reopened`, `ready_for_review`) and pushes to `main`. It has repository-level `contents: read`; its checkout uses `persist-credentials: false`.

## Required application checks

The four application jobs are:

| GitHub Actions job | What it covers |
| --- | --- |
| **Build & Test** | Node 22, clean install, TypeScript type checking, unit/regression tests, production build |
| **Docker Smoke Test** | Docker guest build, server route smoke checks, Playwright desktop/mobile browser tests |
| **Database Tests** | Local Supabase startup, migrations, pgTAP tests |
| **Security & Automation** | npm audit (high severity), security and telemetry test suites |

**Application CI Readiness** is a small, read-only fifth job. It depends on all four application jobs, writes a [job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary), and succeeds **only if all four job results are `success`**. A failed, cancelled or skipped dependency makes readiness fail; it does not turn a failure into a pass. It does **not** approve or start runs on a maintainer's behalf, and it cannot appear if GitHub has not started the workflow.

A PR is **not ready to merge** merely because the Vercel preview is green or a community bot has run. The [Community Automation failure (#135)](https://github.com/KanishJebaMathewM/DSA_Studio/issues/135) and external Vercel authorization are **separate** from these application checks.

## Before approving a run from a fork

GitHub may show `action_required` when its settings require maintainer approval before workflows from an external contributor run. **A new revision can require approval again.** Only a repository maintainer with the required permissions should approve it.

1. Open the PR **Files changed**, review the **latest head commit SHA**, author/fork and change scope, and compare the PR's latest diff with the base branch. Inspect commits individually, not only the PR title or prior approved revision.
2. Look specifically for modified workflows or action references under `.github/workflows/`, helper scripts, build/postinstall scripts, `package.json`/`package-lock.json`, dependency changes, Docker/Compose files, test setup and any commands that execute contributor-controlled content. Review third-party Actions and their versions as carefully as scripts.
3. Check for credential exfiltration, unexpected outbound requests, unsafe shell substitutions, privileged containers, uploads of environment files and attempts to expose tokens or secrets. If suspicious, **do not approve**; request changes or security review.
4. Open **Actions** → the run for that PR and exact commit. If GitHub displays **Approve and run workflows** (or its equivalent) after the review, approve only that inspected revision. Approval is an authorization to execute contributor code, **not** a review approval of the PR.
5. Keep untrusted fork code in the normal `pull_request` CI with read-only permissions, disabled persisted checkout credentials, and **no write-scoped tokens, deployment secrets or privileged `pull_request_target` checkout**. Do not copy production credentials into a fork or its CI to get a green check. A maintainer must review workflow changes before trusting a run.
6. After the run begins, examine **all four** named jobs plus the readiness summary. Check the reported commit against the PR's **current** head again before merging.

> A green run on a prior commit does **not** validate an updated PR head. If GitHub is awaiting approval, keep the PR blocked rather than using an older successful run.

## How to recognize and address statuses

| Situation | Where to look / correct response |
| --- | --- |
| **Missing** | Open the PR **Checks** and **Actions** pages and match the latest head SHA. Check workflow triggers, GitHub Actions availability, and whether the run is awaiting fork approval. No run or missing job is **not a pass**; escalate to a maintainer rather than merging. |
| **`action_required` / approval pending** | Inspect the exact commit and workflow/CI-sensitive files as above; a maintainer may approve the run from Actions. Recheck on each `synchronize` event (new commit). |
| **Queued / in progress / pending** | Let all jobs finish. Do not merge while any application check is incomplete, even if another check has succeeded. |
| **Skipped / cancelled** | Read the job or workflow reason (including concurrency cancellation). Skipped is **not success**; look for a newer run on the current head. If needed, start a new approved run according to repository policy. |
| **Failed** | Open the failed job and logs. Distinguish a code regression from a transient runner/network problem. Ask the contributor to fix code failures; a new commit requires fresh checks and may require another approval. Maintainers with Actions permission can use **Re-run failed jobs** for infrastructure flakes, but must confirm the run is for the current, reviewed SHA. |
| **All four succeeded** | Confirm the current head, the aggregate **Application CI Readiness** job, required reviews and branch/merge checks. The successful runs alone do not override missing reviews or merge conflicts. |
| **Vercel preview needs authorization** | Handle deployment authorization separately; it says nothing about whether the four GitHub Actions application jobs ran. |
| **Community Automation failed** | Track under [#135](https://github.com/KanishJebaMathewM/DSA_Studio/issues/135). Investigate separately; its status must not be used as evidence of application CI success. |

GitHub UI: open the PR → **Checks** (or the **Checks** section of the conversation) → **Details** for individual jobs; use **Actions** to inspect workflow attempts and approvals. Job results must be tied to the exact **commit SHA**, not the branch name alone.

## Evidence from issue #175

Maintainer-verified contributor example: PR [#186](https://github.com/KanishJebaMathewM/DSA_Studio/pull/186). Its first inspected revision had [run 50322247932](https://github.com/KanishJebaMathewM/DSA_Studio/actions/runs/50322247932), and an updated commit had [run 50325614204](https://github.com/KanishJebaMathewM/DSA_Studio/actions/runs/50325614204). Both runs initially needed approval; after approval each finished with **all four** application jobs successful. The two runs have **different head SHAs**, demonstrating why the updated commit must be checked separately. The external preview still required separate authorization.

At the time of the #175 verification, PRs [#148](https://github.com/KanishJebaMathewM/DSA_Studio/pull/148) and [#168](https://github.com/KanishJebaMathewM/DSA_Studio/pull/168) also had four successful jobs on their inspected latest heads. **Always re-check the current SHA and results when using this example; historical green checks are not a live merge recommendation.**

## Before merge: quick checklist

- [ ] Review the current PR head and any workflow/build/dependency changes for security.
- [ ] Confirm the workflow is running the **current** PR SHA (not an older revision or main).
- [ ] Confirm **Build & Test**, **Docker Smoke Test**, **Database Tests**, and **Security & Automation** all completed successfully.
- [ ] Confirm the **Application CI Readiness** aggregate is green (or explain why it is unavailable and manually verify all four).
- [ ] Resolve any missing, pending, cancelled, skipped or failing application checks; do not treat them as passing.
- [ ] Check reviews, conflicts, and any other required repository checks.
- [ ] Treat Vercel and Community Automation results as separate checks, not substitutes.

Repository admins can configure required status checks in branch protection/rulesets so GitHub enforces the readiness gate at merge time. **This documentation and workflow do not themselves alter branch protection settings.**
