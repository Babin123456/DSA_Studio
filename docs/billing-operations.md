# Billing Operations & Pro Launch Runbook

## Access & Cancellation Policy
- Canceled Pro subscriptions retain full Pro access until `paid_through_at`.
- Failed renewals transition the subscription to `past_due` and prompt the member to update their payment method via the account-scoped billing portal.
- Refunds and chargeback disputes revoke Pro access immediately upon verified webhook receipt.

## Webhook Reliability & Redaction
> **Status:** `redactPaymentPayload()`, `evaluateWebhookFailureAlert()`, and `AccountBillingPanel` are standalone helpers in this PR and are **not yet wired** into the live Razorpay billing route on `main` (`#208`).

- Payment payloads can be redacted via `redactPaymentPayload()` before structured logging once connected to the webhook route.
- Consecutive webhook processing failures (`>= 3`) can be evaluated via `evaluateWebhookFailureAlert()` once connected to monitoring/alerting.
- Daily reconciliation should compare Supabase entitlement rows against provider subscription states once scheduled.
