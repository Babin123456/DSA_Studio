# Offline product metric fixtures

These self-contained, fictional examples support the event-design review in
[#112](https://github.com/KanishJebaMathewM/DSA_Studio/issues/112). Run them with Node 22.12+:

```sh
node --test tests/product-metrics-fixtures.test.mjs
```

The same cases run in `npm test`. They use only Node's built-in assertion and test
modules. They make no requests, store nothing and require no account, key, SDK or
application server. The application does not import this file. All identifiers,
dates and payment amounts are invented.

## Checkout cases

A saved eligible attempt is one funnel start, keyed by its checkout ID. A matching
positive, server-verified receipt confirms that attempt once, even if either record
is retried. If the receipt arrives before the attempt, it can join after the attempt
is saved. Confirmations remain in the attempt's original start-date cohort; receipts
after the reporting cutoff do not change that cutoff's result. Sandbox, opted-out
and future attempts are excluded from this fictional analytics funnel.

This example is not a payment verifier, billing ledger or revenue calculation.
`verified: true` is a fixture input that stands for the server-side confirmation
required by #109. Real confirmation must come from that verified payment path;
browser success pages and client-provided flags cannot establish payment. Accounting
and refund rules need their own review and must not depend on analytics consent.

## Learning cases

The example uses `lesson_opened`, `lesson_resumed` and `lesson_completed`, with a
synthetic lesson-attempt ID shared across a resume. These names and version 1 are
review candidates, not an approved collection schema. Each metric counts distinct
attempt/lesson pairs with that event. A resume alone contributes zero completions;
completion retries and reordered delivery contribute one completion for that pair.
Distinct attempts stay separate. Unsupported event names, versions and extra fields
are rejected, and opted-out records contribute nothing.

The fixture allows a completion without its open event, so missing or reordered
records do not invent an open. A production funnel must decide how to label such
incomplete sequences. Resume behavior is exercised only with fictional records;
this does not claim the browser emits these events after #173.

## Review before collection

This change enables no collection and defines no retention policy. Before any
persistent first-party collection, #112 still needs an agreed event schema,
server validation and rate limits, authenticated identity where necessary,
consent/withdrawal behavior, retention/deletion and opt-out rules. Emails, notes,
custom code/input, payment details and unfiltered URLs stay outside the schema.
The existing hosting-analytics coverage is separate from these first-party events.
