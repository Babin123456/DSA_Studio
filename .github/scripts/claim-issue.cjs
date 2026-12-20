const CLAIM_WORD = /(?<![\p{L}\p{M}\p{N}\p{Pc}])claim(?![\p{L}\p{M}\p{N}\p{Pc}])/iu;

module.exports = async function claimIssue({ github, context, core }) {
  const { action, issue, comment } = context.payload;
  const author = comment?.user;
  if (
    action !== "created" ||
    !issue ||
    issue.pull_request ||
    issue.state !== "open" ||
    author?.type !== "User" ||
    !CLAIM_WORD.test(comment.body ?? "")
  ) {
    return;
  }

  const params = { ...context.repo, issue_number: issue.number };
  const { data: current } = await github.rest.issues.get(params);
  if (current.state !== "open" || current.assignees.some(({ login }) => login === author.login)) {
    return;
  }

  const { data: updated } = await github.rest.issues.addAssignees({
    ...params,
    assignees: [author.login],
  });
  if (!updated.assignees.some(({ login }) => login === author.login)) {
    core.warning("GitHub did not add the commenter to the issue assignees.");
  }
};
