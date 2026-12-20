import assert from "node:assert/strict";
import test from "node:test";
import claimIssue from "../.github/scripts/claim-issue.cjs";

function setup({ comment = {}, issue = {}, action = "created", current = {} } = {}) {
  const calls = [];
  const warnings = [];
  const commenter = { login: "contributor", type: "User" };
  const assigned = [{ login: "maintainer" }];
  const repo = { owner: "owner", repo: "studio" };
  const run = () =>
    claimIssue({
      context: {
        repo,
        payload: {
          action,
          issue: { number: 21, state: "open", ...issue },
          comment: { body: "claim", user: commenter, ...comment },
        },
      },
      github: {
        rest: {
          issues: {
            async get() {
              calls.push("get");
              return { data: { state: "open", assignees: assigned, ...current } };
            },
            async addAssignees(params) {
              calls.push(params);
              return { data: { assignees: [...assigned, commenter] } };
            },
          },
        },
      },
      core: { warning: (message) => warnings.push(message) },
    });
  return { run, calls, warnings };
}

test("assigns the commenter without replacing the existing assignees", async () => {
  for (const body of [
    "claim",
    " CLAIM ",
    "/claim",
    "Can I claim this?",
    "Hi!\nI'd like to CLAIM it.",
    "I’d like to — claim — this issue.",
  ]) {
    const { run, calls } = setup({ comment: { body } });
    await run();
    assert.deepEqual(calls, [
      "get",
      { owner: "owner", repo: "studio", issue_number: 21, assignees: ["contributor"] },
    ]);
  }
});

test("ignores PR comments, bots, closed issues, edited comments, and partial words", async () => {
  for (const payload of [
    { issue: { pull_request: {} } },
    { issue: { state: "closed" } },
    { action: "edited" },
    { comment: { user: { login: "a-bot", type: "Bot" } } },
    { comment: { body: "I'd like to work on this." } },
    { comment: { body: "Can I reclaim this?" } },
    { comment: { body: "Is anyone claiming this?" } },
    { comment: { body: "réclaim" } },
    { comment: { body: "re\u0301claim" } },
    { comment: { body: "claimé" } },
  ]) {
    const { run, calls } = setup(payload);
    await run();
    assert.deepEqual(calls, []);
  }
});

test("skips an issue closed or assigned while the job was queued", async () => {
  for (const current of [{ state: "closed" }, { assignees: [{ login: "contributor" }] }]) {
    const { run, calls } = setup({ current });
    await run();
    assert.deepEqual(calls, ["get"]);
  }
});
