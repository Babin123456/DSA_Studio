# DSA Studio Pro billing

Both Pro plans give signed-in members the same weekly practice report. The marked prices appear on the pricing page. Razorpay charges the current price each billing cycle.

| Plan        | Marked price | Current price | Razorpay plan                              |
| ----------- | -----------: | ------------: | ------------------------------------------ |
| Free        |           ₹0 |            ₹0 | None                                       |
| Pro Monthly |          ₹99 | ₹49 per month | INR, `monthly`, interval `1`, `4900` paise |
| Pro Yearly  |         ₹999 | ₹399 per year | INR, `yearly`, interval `1`, `39900` paise |

Monthly subscriptions run for up to 12 payments. Yearly subscriptions run for up to 5 payments. Customers can cancel future renewals and keep access through the paid period.

## Staging

1. Link the Supabase CLI to the staging project with `supabase link --project-ref <staging-project-ref>` and run `supabase db push` to apply the billing migration. Configure the staging URL and publishable key as usual.
2. Switch the Razorpay Dashboard to **Test Mode**. Under **Subscriptions → Plans**, create the two paid plans in the table. Generate Test Mode API credentials under **Account & Settings → API Keys** and copy the merchant account ID.
3. In the staging deployment's server environment, set `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_ACCOUNT_ID`, `RAZORPAY_MONTHLY_PLAN_ID`, `RAZORPAY_YEARLY_PLAN_ID`, `RAZORPAY_WEBHOOK_SECRET`, and `SUPABASE_SERVICE_ROLE_KEY`. Use a dedicated webhook secret. Keep these settings out of client environment variables and Git. Redeploy after saving them.
4. Under **Account & Settings → Webhooks**, register `https://<staging-domain>/api/billing/razorpay/webhook` with the same webhook secret. Use an HTTPS endpoint reachable by Razorpay. Subscribe to `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.updated`, `subscription.pending`, `subscription.halted`, `subscription.paused`, `subscription.resumed`, `subscription.cancelled`, `subscription.completed`, `refund.processed`, `payment.dispute.created`, `payment.dispute.won`, and `payment.dispute.lost`.
5. Use separate signed-in test accounts to complete Monthly and Yearly checkout. Confirm Razorpay shows the correct amount and interval, then return to Pricing and check that the report unlocks after a verified charge. Start checkout from two tabs for the same account and confirm they resume the same checkout. Test a renewal, failed payment, cycle-end cancellation, refund, and webhook redelivery.

The app grants access through the end of a verified paid period. A failed renewal leaves prior paid time in place. Cycle-end cancellation stops renewals and preserves prior paid time. A full refund or unresolved or lost dispute removes the affected charge from the access calculation. Partial refunds preserve access. The app relies on Razorpay's payment notifications for receipts and failed-payment recovery.

The billing event table stores event IDs and event types. It contains no raw payment payloads. When a delivery fails, look it up by event ID in Razorpay and use the provider's replay controls after correcting the configuration or database error. If a checkout reservation is left pending after a timeout, compare its ID with the `studio_checkout` note in the Dashboard. The attempt keeps its authorization deadline so another tab cannot create a second checkout during an ambiguous response.

## Live configuration

After staging passes, confirm Subscriptions is enabled for the production merchant. Apply the billing migration to production and repeat setup in Razorpay Live Mode with two live plan IDs, live API keys, and a dedicated live webhook secret. Configure the production HTTPS endpoint and set `RAZORPAY_MODE=live` on the production deployment. Leave `RAZORPAY_MODE` empty in environments without billing.

- [Create Razorpay plans](https://razorpay.com/docs/api/payments/subscriptions/create-plan)
- [Test Razorpay subscriptions](https://razorpay.com/docs/payments/subscriptions/test)
- [Razorpay subscription events](https://razorpay.com/docs/webhooks/subscriptions)
- [Razorpay webhook validation and tests](https://razorpay.com/docs/webhooks/validate-test)
