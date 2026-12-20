import { useRef, useState } from "react";
import { Link, createFileRoute, useHydrated } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CreditCard,
  FlaskConical,
  Link2,
  Users,
} from "lucide-react";
import { checkCoupon } from "@/lib/coupon.functions";
import { AppShell } from "@/components/AppShell";
import { StudioLogo } from "@/components/StudioLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ProgressBar";

const plans = [
  {
    id: "free",
    name: "Free",
    price: 0,
    markedPrice: 0,
    goal: 0,
    description: "Learn and practice at your own pace.",
  },
  {
    id: "plus",
    name: "Plus",
    price: 199,
    markedPrice: 299,
    goal: 5,
    description: "For a regular practice routine.",
  },
  {
    id: "pro",
    name: "Pro",
    price: 399,
    markedPrice: 599,
    goal: 10,
    description: "For deeper review and more sharing options.",
  },
] as const;

const OFFER_END = Date.parse("2027-01-01T00:00:00+05:30");
const formatPrice = (amount: number) => "₹" + amount;

const sharedFeatures = [
  "Problem Library and guided visualizations",
  "Study sessions, notes, and progress tracking",
];
const tierFeatures = {
  free: sharedFeatures,
  plus: ["Everything in Free", "Larger study queues", "More custom sheets"],
  pro: ["Everything in Plus", "Expanded sharing options", "Detailed progress reports"],
};
const comparison = [
  {
    name: "Problem Library, visualizations, notes, and study sessions",
    available: [true, true, true],
  },
  { name: "Larger queues and more sheets", available: [false, true, true] },
  { name: "Expanded sharing and detailed reports", available: [false, false, true] },
];

type PreviewPlan = "plus" | "pro";

export const Route = createFileRoute("/pricing")({
  validateSearch: (search): { ref?: string } => ({
    ref:
      typeof search.ref === "string" && /^demo-[a-f0-9-]{36}$/.test(search.ref)
        ? search.ref
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Plans and Pricing | DSA Studio" },
      {
        name: "description",
        content: "Compare the free workspace with illustrative Plus and Pro plans.",
      },
    ],
  }),
  loader: () => Date.now() < OFFER_END,
  component: Pricing,
});

function Pricing() {
  const hydrated = useHydrated();
  const { ref } = Route.useSearch();
  const offerActive = Route.useLoaderData();
  const demoHeading = useRef<HTMLHeadingElement>(null);
  const [selection, setSelection] = useState<PreviewPlan>("plus");
  const [referral, setReferral] = useState("");
  const [invites, setInvites] = useState(0);
  const [paid, setPaid] = useState<Partial<Record<PreviewPlan, boolean>>>({});
  const [message, setMessage] = useState("");
  const selected = selection === "plus" ? plans[1] : plans[2];
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<"idle" | "checking" | "invalid" | "error" | "applied">(
    "idle",
  );
  const subtotal = offerActive ? selected.price : selected.markedPrice;
  const discount = coupon === "applied" ? subtotal : 0;
  const checkoutPrice = subtotal - discount;
  const unlocked = Boolean(paid[selection] || invites >= selected.goal);

  function previewPlan(id: PreviewPlan) {
    setSelection(id);
    setMessage("");
    demoHeading.current?.focus();
  }

  async function shareLink() {
    const link =
      referral || new URL("/pricing?ref=demo-" + crypto.randomUUID(), window.location.origin).href;
    setReferral(link);
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Sample referral link copied.");
    } catch {
      setMessage("Select the sample URL to copy it.");
    }
  }

  return (
    <AppShell title="Pricing">
      <div className="mx-auto w-full max-w-6xl space-y-6 pb-8">
        <header className="visualization-stage overflow-hidden rounded-xl border border-border/70 p-5 sm:p-8">
          <StudioLogo className="mb-4 size-14 rounded-xl border border-border bg-background object-contain" />
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Plans and pricing</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Start with the free practice workspace. Preview what Plus and Pro could add to your
            routine.
          </p>
          <p className="mt-4 flex items-center gap-2 text-sm font-medium text-primary">
            <FlaskConical aria-hidden="true" className="size-4" />
            Plus and Pro are demos. No payment is collected.
          </p>
          {offerActive && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-lg border border-primary/20 bg-primary-soft px-3 py-2 text-sm font-semibold text-foreground">
              <CalendarDays aria-hidden="true" className="size-4 text-primary" />
              Demo offer ends <time dateTime="2026-12-31">31 December 2026</time> (IST)
            </p>
          )}
          {ref && (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              You opened a sample referral link.
            </p>
          )}
        </header>

        <div className="grid gap-3 lg:grid-cols-3">
          {plans.map((plan) => (
            <section
              key={plan.id}
              aria-label={plan.name + " plan"}
              className={
                "flex min-w-0 flex-col rounded-xl border bg-card p-5 shadow-sm " +
                (selection === plan.id
                  ? "border-primary/60 bg-linear-to-b from-primary/8 to-card"
                  : "border-border/70")
              }
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">{plan.name}</h3>
                <span className="text-xs font-medium text-muted-foreground">
                  {plan.id === "free" ? "Available now" : "Preview"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
              <div className="mt-5 min-h-17">
                {plan.id !== "free" && offerActive && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      Marked price <del>{formatPrice(plan.markedPrice)}</del>
                    </span>
                    <span className="rounded-md bg-primary-soft px-2 py-0.5 font-semibold text-foreground">
                      Save {formatPrice(plan.markedPrice - plan.price)}
                    </span>
                  </div>
                )}
                <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">
                  {formatPrice(offerActive ? plan.price : plan.markedPrice)}
                  {plan.id !== "free" && (
                    <span className="ml-1 text-sm font-normal text-muted-foreground">
                      / month in demo
                    </span>
                  )}
                </p>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {plan.id === "free"
                  ? "Free to get started"
                  : "Or simulate " + plan.goal + " invitations"}
              </p>
              <ul className="my-5 flex-1 space-y-2 text-sm">
                {tierFeatures[plan.id].map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                    {feature}
                  </li>
                ))}
              </ul>
              {plan.id === "free" ? (
                <Button asChild variant="outline">
                  <Link to="/problems" search={{}}>
                    Browse problems <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant={selection === plan.id ? "default" : "outline"}
                  aria-pressed={selection === plan.id}
                  onClick={() => previewPlan(plan.id === "plus" ? "plus" : "pro")}
                >
                  Preview {plan.name} <ArrowRight aria-hidden="true" />
                </Button>
              )}
            </section>
          ))}
        </div>

        <section
          aria-labelledby="pricing-demo"
          className="space-y-4 rounded-xl border border-border/70 bg-card p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3
                id="pricing-demo"
                ref={demoHeading}
                tabIndex={-1}
                className="scroll-mt-24 text-xl font-semibold"
              >
                Try the {selected.name} demo
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Simulate a checkout or reach the invitation target.
              </p>
            </div>
            {unlocked && (
              <span
                role="status"
                className="rounded-full bg-success/12 px-3 py-1 text-sm font-medium text-success"
              >
                Demo plan unlocked
              </span>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <section className="space-y-3 rounded-lg border border-border/70 bg-surface-muted/65 p-4">
              <h4 className="flex items-center gap-2 text-sm font-semibold">
                <CreditCard aria-hidden="true" className="size-4 text-primary" /> Sample checkout
              </h4>
              <p className="text-sm text-muted-foreground">
                See the confirmation without entering any payment details.
              </p>
              {!paid[selection] && (
                <form
                  className="space-y-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (!code.trim() || coupon === "checking" || coupon === "applied") return;
                    setCoupon("checking");
                    setMessage("");
                    try {
                      const accepted = await checkCoupon({ data: code });
                      setCoupon(accepted ? "applied" : "invalid");
                      if (accepted) setCode("");
                    } catch {
                      setCoupon("error");
                    }
                  }}
                >
                  <label htmlFor="coupon" className="text-sm font-medium">
                    Coupon code
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="coupon"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={coupon === "applied" ? "Coupon applied" : "Enter coupon code"}
                      maxLength={32}
                      value={code}
                      disabled={!hydrated || coupon === "applied" || coupon === "checking"}
                      aria-invalid={coupon === "invalid"}
                      onChange={(event) => {
                        setCode(event.target.value);
                        setCoupon("idle");
                      }}
                    />
                    {coupon === "applied" ? (
                      <Button
                        key="remove"
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setCode("");
                          setCoupon("idle");
                        }}
                      >
                        Remove
                      </Button>
                    ) : (
                      <Button
                        key="apply"
                        type="submit"
                        disabled={!code.trim() || coupon === "checking"}
                      >
                        {coupon === "checking" ? "Checking..." : "Apply"}
                      </Button>
                    )}
                  </div>
                  <p role="status" className="text-xs text-muted-foreground">
                    {coupon === "invalid" ? (
                      "Unknown code. Check your entry."
                    ) : coupon === "error" ? (
                      "Unable to verify the coupon. Try again."
                    ) : discount ? (
                      <span className="text-success">
                        100% off &middot; You save {formatPrice(discount)} on {selected.name}
                      </span>
                    ) : null}
                  </p>
                </form>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(paid[selection]) || coupon === "checking"}
                onClick={() => {
                  setPaid((previous) => ({ ...previous, [selection]: true }));
                  setMessage("Simulated " + formatPrice(checkoutPrice) + " checkout complete.");
                }}
              >
                {paid[selection]
                  ? "Simulation complete"
                  : "Simulate " + formatPrice(checkoutPrice) + " checkout"}
              </Button>
            </section>
            <section className="min-w-0 space-y-3 rounded-lg border border-border/70 bg-surface-muted/65 p-4">
              <h4 className="flex items-center gap-2 text-sm font-semibold">
                <Users aria-hidden="true" className="size-4 text-primary" /> Sample invitations
              </h4>
              <p className="text-sm tabular-nums text-muted-foreground">
                {Math.min(invites, selected.goal)} of {selected.goal} demo sign-ups
              </p>
              <ProgressBar label="Demo invitations" value={(invites / selected.goal) * 100} />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={shareLink}>
                  <Link2 aria-hidden="true" /> Copy sample link
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={invites >= selected.goal}
                  onClick={() => setInvites((count) => Math.min(count + 1, selected.goal))}
                >
                  Simulate a sign-up
                </Button>
              </div>
              {referral && (
                <Input
                  readOnly
                  aria-label="Sample referral URL"
                  value={referral}
                  onFocus={(event) => event.target.select()}
                />
              )}
            </section>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
            {(invites > 0 || referral || paid.plus || paid.pro) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setInvites(0);
                  setPaid({});
                  setReferral("");
                  setMessage("Demo reset.");
                }}
              >
                Reset demo
              </Button>
            )}
          </div>
        </section>

        <section
          aria-labelledby="plan-comparison"
          className="rounded-xl border border-border/70 bg-card p-4 sm:p-6"
        >
          <h3 id="plan-comparison" className="mb-4 text-xl font-semibold">
            Compare plans
          </h3>
          <div className="overflow-x-auto rounded-lg border border-border/70">
            <table className="w-full min-w-[19rem] text-left text-xs sm:text-sm">
              <thead className="bg-muted/60">
                <tr>
                  <th scope="col" className="px-3 py-3">
                    Feature
                  </th>
                  {plans.map(({ id, name }) => (
                    <th key={id} scope="col" className="px-2 py-3 text-center">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparison.map(({ name, available }) => (
                  <tr key={name} className="border-t border-border/60">
                    <th scope="row" className="px-3 py-3 font-medium">
                      {name}
                    </th>
                    {available.map((included, index) => (
                      <td key={plans[index].id} className="px-2 py-3 text-center">
                        {included ? (
                          <Check aria-hidden="true" className="mx-auto size-4 text-primary" />
                        ) : (
                          <span aria-hidden="true">—</span>
                        )}
                        <span className="sr-only">{included ? "Included" : "Unavailable"}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
