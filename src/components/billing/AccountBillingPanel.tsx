import { describeAccessPolicy, type BillingSummary } from "@/lib/billing-controls";

export interface AccountBillingPanelProps {
  summary: BillingSummary;
  onOpenPortal?: () => void;
  onCancelSubscription?: () => void;
  busy?: boolean;
}

export function AccountBillingPanel({
  summary,
  onOpenPortal,
  onCancelSubscription,
  busy = false,
}: AccountBillingPanelProps) {
  const policyText = describeAccessPolicy(summary);

  return (
    <section
      aria-labelledby="account-billing-heading"
      className="rounded-2xl border border-border bg-card p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="account-billing-heading" className="text-base font-semibold text-foreground">
            Subscription &amp; Billing
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">{policyText}</p>
        </div>
        <span className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-foreground">
          {summary.planName} · {summary.status}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-background p-3">
          <dt className="text-xs text-muted-foreground">Plan</dt>
          <dd className="mt-1 font-medium text-foreground">{summary.planName}</dd>
        </div>
        <div className="rounded-xl border border-border bg-background p-3">
          <dt className="text-xs text-muted-foreground">
            {summary.cancelAtPeriodEnd ? "Paid through" : "Next charge"}
          </dt>
          <dd className="mt-1 font-medium text-foreground">
            {(summary.cancelAtPeriodEnd ? summary.paidThroughAt : summary.nextChargeAt)?.slice(
              0,
              10,
            ) ?? "—"}
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-background p-3">
          <dt className="text-xs text-muted-foreground">Receipt / Invoice</dt>
          <dd className="mt-1 font-medium text-foreground">
            {summary.latestInvoiceUrl ? (
              <a
                href={summary.latestInvoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-primary"
              >
                View latest invoice
              </a>
            ) : (
              "None yet"
            )}
          </dd>
        </div>
      </dl>

      {summary.portalEligible && (
        <div className="mt-4 flex flex-wrap gap-2">
          {onOpenPortal && (
            <button
              type="button"
              disabled={busy}
              onClick={onOpenPortal}
              className="rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              Manage payment details
            </button>
          )}
          {onCancelSubscription && !summary.cancelAtPeriodEnd && summary.status === "active" && (
            <button
              type="button"
              disabled={busy}
              onClick={onCancelSubscription}
              className="rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60"
            >
              Cancel subscription
            </button>
          )}
        </div>
      )}
    </section>
  );
}
