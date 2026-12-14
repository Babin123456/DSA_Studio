# Billing Operations & Pro Launch Runbook

## Access & Cancellation Policy
- Canceled Pro subscriptions retain full Pro access until `paid_through_at`.
- Failed renewals transition the subscription to `past_due` and prompt the member to update their payment method via the account-scoped billing portal.
- Refunds and chargeback disputes revoke Pro access immediately upon verified webhook receipt.

## Webhook Reliability & Redaction
- All payment payloads are redacted via `redactPaymentPayload()` before structured logging.
- Consecutive webhook processing failures (`>= 3`) trigger an operational alert (`evaluateWebhookFailureAlert()`).
- Daily reconciliation compares Supabase entitlement rows against provider subscription states.
