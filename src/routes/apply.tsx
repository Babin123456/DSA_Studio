import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, Copy, LifeBuoy, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CommunityBadgeCard } from "@/components/CommunityRecognition";
import { CommunityGithubAccess } from "@/components/CommunityGithubAccess";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/use-online";
import { communityMembershipKey, useCommunityMembership } from "@/hooks/useCommunityMembership";
import { cn } from "@/lib/utils";
import {
  communityApplication,
  communityGithubLinkResult,
  communityRole,
  communityRoleLabels,
  communityRoles,
  referralCode,
  type CommunityApplication,
  type CommunityGithubLinkResult,
  type CommunityRole,
} from "@/lib/community";
import { submitCommunityApplication } from "@/lib/community.functions";

const roleDetails = {
  ambassador: {
    description: "Bring your campus, club, or study group into the practice.",
    prompt: "Who would you bring together, and how would you help them get started?",
  },
  contributor: {
    description: "Improve the problems, docs, or code that learners use every day.",
    prompt: "What would you improve in DSA Studio, and what would you tackle first?",
  },
} as const;

export const Route = createFileRoute("/apply")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    role: CommunityRole;
    ref?: string;
    githubLink?: CommunityGithubLinkResult;
  } => ({
    role: communityRole.catch("ambassador").parse(search.role),
    ref: referralCode.optional().catch(undefined).parse(search.ref),
    githubLink: communityGithubLinkResult.parse(search.githubLink),
  }),
  head: () => ({ meta: [{ title: "Join the community | DSA Studio" }] }),
  component: ApplyPage,
});

function ApplyPage() {
  const { user } = useAuth();
  return (
    <AppShell title="Community application">
      <Application key={user?.id} />
    </AppShell>
  );
}

function Application() {
  const { role, ref, githubLink } = Route.useSearch();
  const { user, isAuthenticated, isLoading } = useAuth();
  const online = useOnline();
  const client = useQueryClient();
  const membershipKey = communityMembershipKey(user?.id, ref);
  const membership = useCommunityMembership(ref);
  const application = useMutation({
    mutationFn: (data: CommunityApplication) =>
      submitCommunityApplication({ data, signal: AbortSignal.timeout(15_000) }),
    networkMode: "always",
    onSuccess: async (result) => {
      if (result.ok) {
        await client.cancelQueries({ queryKey: membershipKey });
        client.setQueryData(membershipKey, result.membership);
        void client.invalidateQueries({ queryKey: ["community-leaderboard"] });
        void client.invalidateQueries({ queryKey: ["community-profile", user?.id] });
      }
    },
  });

  const [name, setName] = useState(user?.name ?? "");
  const [answers, setAnswers] = useState({ ambassador: "", contributor: "" });
  const [validation, setValidation] = useState("");
  const next = "/apply?" + new URLSearchParams(ref ? { role, ref } : { role });
  const accepted = membership.data?.roles.some((entry) => entry.role === role);
  const github = membership.data?.verifiedGithubLogin;
  const label = communityRoleLabels[role];
  const requestForRole = application.variables?.role === role;
  const submissionMessage =
    requestForRole && application.data?.ok === false
      ? application.data.message
      : requestForRole && application.isError
        ? "We couldn't confirm your submission. Your draft is still here and you can try again."
        : "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!online || application.isPending) return;
    const parsed = communityApplication.safeParse({
      role,
      name,
      github,
      impact: answers[role],
      referral: ref,
    });
    if (!parsed.success) {
      setValidation("Enter your name and write at least 30 characters about your plans.");
      return;
    }
    setValidation("");
    application.mutate(parsed.data);
  }

  return (
    <section
      aria-labelledby="community-title"
      className="mx-auto my-1 grid w-full max-w-6xl overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-xl md:my-3 md:grid-cols-[0.95fr_1.05fr]"
    >
      <div className="border-b border-border/70 bg-linear-to-br from-primary/20 via-primary/5 to-background p-4 md:border-r md:border-b-0 md:p-7 xl:[@media(min-height:800px)]:p-9">
        <h2
          id="community-title"
          className="max-w-md text-2xl leading-[1.08] font-semibold tracking-tight md:text-4xl xl:[@media(min-height:800px)]:text-5xl"
        >
          Join the DSA Studio community
        </h2>
        <p className="mt-2 max-w-sm text-sm leading-snug text-muted-foreground">
          Build Studio with the open-source team, or help learners get started in your community.
        </p>

        <nav
          aria-label="Application role"
          className="mt-3 grid grid-cols-2 gap-2 md:mt-6 md:grid-cols-1"
        >
          {communityRoles.map((value) => {
            const { description } = roleDetails[value];
            const joined = membership.data?.roles.some((entry) => entry.role === value);
            return (
              <Link
                key={value}
                to="/apply"
                search={{ role: value, ref, githubLink }}
                aria-current={role === value ? "page" : undefined}
                onClick={() => setValidation("")}
                className={cn(
                  "group flex min-w-0 items-center gap-1.5 rounded-xl border px-2 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:grid md:grid-cols-[3rem_1fr_auto] md:gap-3 md:px-3 md:py-2.5",
                  role === value
                    ? "border-primary/50 bg-primary/10"
                    : "border-border/80 bg-card/65 hover:border-primary/35",
                )}
              >
                <img
                  src={`/community/${value}-emblem.png`}
                  alt=""
                  width={48}
                  height={48}
                  className="size-6 shrink-0 md:size-12"
                />
                <span>
                  <span className="block font-semibold">
                    {communityRoleLabels[value]}
                    {joined && (
                      <span className="ml-2 text-xs font-medium text-primary">Joined</span>
                    )}
                  </span>
                  <span className="mt-1 hidden text-sm leading-snug text-muted-foreground md:block">
                    {description}
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className={cn(
                    "mt-1 hidden size-4 text-primary md:block",
                    role !== value && "opacity-50 group-hover:opacity-100",
                  )}
                />
              </Link>
            );
          })}
        </nav>

        <p className="mt-2 text-xs text-muted-foreground md:hidden">
          {roleDetails[role].description}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 md:mt-4">
          <Button asChild variant="ghost" size="sm">
            <Link to="/leaderboard" search={{ filter: "all", page: 1 }}>
              <Trophy aria-hidden="true" /> Leaderboard
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/help">
              <LifeBuoy aria-hidden="true" /> Support
            </Link>
          </Button>
        </div>
      </div>

      <div className="min-w-0 space-y-3 p-4 md:p-7 xl:[@media(min-height:800px)]:p-9">
        <div>
          <h3 className="text-xl font-semibold tracking-tight md:text-2xl">{label} application</h3>
          <p className="mt-1 text-sm leading-snug text-muted-foreground">
            You can apply to both tracks.
          </p>
        </div>

        {!online ? (
          <p role="status" className="text-sm text-muted-foreground">
            You're offline. Reconnect to check your membership or submit your application.
          </p>
        ) : isLoading ? (
          <p role="status" className="text-sm text-muted-foreground">
            Checking your Studio session…
          </p>
        ) : !isAuthenticated ? (
          <div className="max-w-sm space-y-3">
            <p className="text-sm leading-relaxed">
              Continue with GitHub to apply. If you've already had a pull request merged or an issue
              marked complete, use that GitHub account to claim your contributor badge.
            </p>
            <CommunityGithubAccess next={next} linkResult={githubLink} />
          </div>
        ) : membership.data === null || (membership.isError && !membership.data) ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm">
              {membership.data === null
                ? "Community applications are temporarily unavailable."
                : "We couldn't check your membership."}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void membership.refetch()}
              disabled={membership.isFetching}
            >
              {membership.isFetching ? "Checking…" : "Try again"}
            </Button>
          </div>
        ) : !membership.data ? (
          <p role="status" className="text-sm text-muted-foreground">
            Checking your membership…
          </p>
        ) : accepted ? (
          <div className="space-y-3">
            <div
              role={requestForRole && application.data?.ok ? "status" : undefined}
              className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3"
            >
              <BadgeCheck aria-hidden="true" className="size-6 shrink-0 text-primary" />
              <div>
                <h4 className="font-semibold">You're a DSA Studio {label.toLowerCase()}</h4>
                <p className="mt-1 text-sm text-muted-foreground">
                  Your badge is active on your profile and the leaderboard.
                </p>
              </div>
            </div>
            <CommunityBadgeCard role={role} githubId={membership.data.githubId} share />
            <Link
              to="/profile"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              View your Studio profile <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        ) : !github ? (
          <div className="max-w-sm space-y-3">
            <h4 className="font-semibold">Connect GitHub to apply</h4>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Add GitHub to your existing Studio account to verify your contributions and keep your
              practice history together.
            </p>
            <CommunityGithubAccess next={next} linkResult={githubLink} />
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="applicant-name">Name</Label>
              <Input
                id="applicant-name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={2}
                maxLength={100}
                required
              />
            </div>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <BadgeCheck aria-hidden="true" className="size-4 shrink-0 text-primary" />
              <span>
                Verified GitHub account{" "}
                <strong className="font-medium text-foreground">@{github}</strong>
              </span>
            </p>
            <div className="space-y-2">
              <Label htmlFor="applicant-impact">{roleDetails[role].prompt}</Label>
              <Textarea
                id="applicant-impact"
                className="min-h-16 md:min-h-24"
                aria-describedby="impact-length"
                placeholder="Tell us what you'd like to do."
                value={answers[role]}
                onChange={(event) => setAnswers({ ...answers, [role]: event.target.value })}
                minLength={30}
                maxLength={1800}
                required
              />
              <p id="impact-length" className="text-xs text-muted-foreground">
                30 to 1,800 characters
              </p>
            </div>
            {(validation || submissionMessage) && (
              <p role="alert" className="text-sm text-destructive">
                {validation || submissionMessage}
              </p>
            )}
            <Button type="submit" size="lg" disabled={application.isPending}>
              {requestForRole && application.isPending ? "Submitting…" : "Submit application"}
              <ArrowRight aria-hidden="true" />
            </Button>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Your name and response stay private. The leaderboard shows your GitHub username,
              badges, and score.
            </p>
          </form>
        )}
        {online && membership.data?.referralCode && (
          <ReferralLink code={membership.data.referralCode} />
        )}
      </div>
    </section>
  );
}

function ReferralLink({ code }: { code: string }) {
  const path = "/apply?" + new URLSearchParams({ ref: code });
  const [copyStatus, setCopyStatus] = useState("");
  const [copyUrl, setCopyUrl] = useState("");

  async function copy() {
    const url = new URL(path, window.location.origin).href;
    setCopyUrl(url);
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Referral link copied.");
    } catch {
      setCopyStatus("Select the referral link to copy it manually.");
    }
  }

  return (
    <div className="space-y-2 border-t border-border/70 pt-4">
      <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
        <Copy aria-hidden="true" /> Copy referral link
      </Button>
      <p className="text-xs text-muted-foreground">
        Earn points when someone first joins through your link.
      </p>
      {copyUrl && copyStatus !== "Referral link copied." && (
        <Input
          aria-label="Your program referral link"
          value={copyUrl}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
      {copyStatus && (
        <p role="status" className="text-sm text-muted-foreground">
          {copyStatus}
        </p>
      )}
    </div>
  );
}
