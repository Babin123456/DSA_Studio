import assert from "node:assert/strict";
import test from "node:test";

// Review-only, fictional records. Nothing here is imported by the application.
const cutoff = "2026-01-08T00:00:00Z";
const checkout = (id, overrides = {}) => ({
  id,
  startedAt: "2026-01-01T12:00:00Z",
  environment: "production",
  analyticsConsent: true,
  ...overrides,
});
const receipt = (checkoutId, overrides = {}) => ({
  id: "receipt-1",
  checkoutId,
  confirmedAt: "2026-01-02T12:00:00Z",
  verified: true,
  amountMinor: 100,
  ...overrides,
});

// Join by saved attempt, not arrival order; count at most one conversion per attempt.
function checkoutMetrics(attempts, receipts, asOf = cutoff) {
  const eligible = new Map(
    attempts
      .filter(
        (row) => row.analyticsConsent && row.environment === "production" && row.startedAt <= asOf,
      )
      .map((row) => [row.id, row]),
  );
  const confirmed = new Set(
    receipts
      .filter(
        (row) =>
          row.verified &&
          row.amountMinor > 0 &&
          row.confirmedAt <= asOf &&
          eligible.has(row.checkoutId),
      )
      .map((row) => row.checkoutId),
  );
  return [...eligible.values()].map((row) => ({
    checkoutId: row.id,
    cohort: row.startedAt.slice(0, 10),
    confirmed: confirmed.has(row.id),
  }));
}

test("checkout and receipt retries do not create additional starts or confirmations", () => {
  const attempt = checkout("attempt-1");
  assert.deepEqual(
    checkoutMetrics([attempt, attempt], [receipt(attempt.id), receipt(attempt.id)]),
    [{ checkoutId: attempt.id, cohort: "2026-01-01", confirmed: true }],
  );
});

test("a receipt delivered before its saved checkout is joined when the attempt arrives", () => {
  const paid = receipt("attempt-1");
  assert.deepEqual(checkoutMetrics([], [paid]), []);
  assert.equal(checkoutMetrics([checkout(paid.checkoutId)], [paid])[0].confirmed, true);
});

test("a late positive receipt stays in its original start cohort", () => {
  const attempt = checkout("attempt-1");
  const paid = receipt(attempt.id, { confirmedAt: "2026-01-07T23:59:59Z" });
  assert.deepEqual(checkoutMetrics([attempt], [paid]), [
    { checkoutId: attempt.id, cohort: "2026-01-01", confirmed: true },
  ]);
  assert.equal(checkoutMetrics([attempt], [paid], "2026-01-06T00:00:00Z")[0].confirmed, false);
});

test("sandbox, opted-out and future attempts are excluded from the fictional funnel", () => {
  const attempts = [
    checkout("sandbox", { environment: "sandbox" }),
    checkout("declined", { analyticsConsent: false }),
    checkout("future", { startedAt: "2026-01-09T00:00:00Z" }),
  ];
  assert.deepEqual(
    checkoutMetrics(
      attempts,
      attempts.map((row) => receipt(row.id)),
    ),
    [],
  );
});

test("unverified, nonpositive and unmatched receipts cannot confirm a checkout", () => {
  const attempt = checkout("attempt-1");
  const receipts = [
    receipt(attempt.id, { verified: false }),
    receipt(attempt.id, { amountMinor: 0 }),
    receipt(attempt.id, { amountMinor: -100 }),
    receipt("unknown-attempt"),
  ];
  assert.equal(checkoutMetrics([attempt], receipts)[0].confirmed, false);
});

const lesson = (type, overrides = {}) => ({
  version: 1,
  type,
  attemptId: "fictional-attempt-1",
  lessonId: "binary-search",
  analyticsConsent: true,
  ...overrides,
});

// Candidate names only, pending #112's schema/consent review. No collector or storage.
function lessonMetrics(events) {
  const attempts = new Map();
  const allowed = new Set(["version", "type", "attemptId", "lessonId", "analyticsConsent"]);
  for (const event of events) {
    assert.equal(
      Object.keys(event).every((key) => allowed.has(key)),
      true,
      "unknown field",
    );
    assert.equal(event.version, 1, "unknown version");
    assert.equal(
      ["lesson_opened", "lesson_resumed", "lesson_completed"].includes(event.type),
      true,
    );
    assert.equal(typeof event.attemptId === "string" && event.attemptId.length > 0, true);
    assert.equal(typeof event.lessonId === "string" && event.lessonId.length > 0, true);
    assert.equal(typeof event.analyticsConsent, "boolean");
    if (!event.analyticsConsent) continue;
    const key = JSON.stringify([event.attemptId, event.lessonId]);
    const stages = attempts.get(key) ?? new Set();
    stages.add(event.type);
    attempts.set(key, stages);
  }
  return {
    opened: [...attempts.values()].filter((stages) => stages.has("lesson_opened")).length,
    resumed: [...attempts.values()].filter((stages) => stages.has("lesson_resumed")).length,
    completed: [...attempts.values()].filter((stages) => stages.has("lesson_completed")).length,
  };
}

test("resuming a lesson does not count as a completion", () => {
  assert.deepEqual(lessonMetrics([lesson("lesson_opened"), lesson("lesson_resumed")]), {
    opened: 1,
    resumed: 1,
    completed: 0,
  });
});

test("completion retries and reordered delivery count one completed learning attempt", () => {
  const events = [
    lesson("lesson_opened"),
    lesson("lesson_resumed"),
    lesson("lesson_completed"),
    lesson("lesson_completed"),
  ];
  const expected = { opened: 1, resumed: 1, completed: 1 };
  assert.deepEqual(lessonMetrics(events), expected);
  assert.deepEqual(lessonMetrics(events.toReversed()), expected);
});

test("distinct lesson attempts remain separate, and opted-out events contribute nothing", () => {
  assert.deepEqual(
    lessonMetrics([
      lesson("lesson_completed"),
      lesson("lesson_completed", { attemptId: "fictional-attempt-2" }),
      lesson("lesson_completed", { analyticsConsent: false }),
    ]),
    { opened: 0, resumed: 0, completed: 2 },
  );
});

test("unsupported fields, event names and versions are rejected", () => {
  assert.throws(() => lessonMetrics([lesson("lesson_opened", { url: "https://example.invalid" })]));
  assert.throws(() => lessonMetrics([lesson("lesson_opened", { version: 2 })]));
  assert.throws(() => lessonMetrics([lesson("unknown_event")]));
  assert.throws(() => lessonMetrics([lesson("lesson_completed", { attemptId: "" })]));
});
