import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, CodeXml, Copy, Megaphone, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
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
    icon: Megaphone,
    description: "Bring your campus, club, or study group into the practice.",
    prompt: "Who would you bring together, and how would you help them get started?",
  },
  contributor: {
    icon: CodeXml,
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
  const membershipKey = communityMembershipKey(user?.id);
  const membership = useCommunityMembership();
  const application = useMutation({
    mutationFn: (data: CommunityApplication) =>
      submitCommunityApplication({ data, signal: AbortSignal.timeout(15_000) }),
    networkMode: "always",
    onSuccess: async (result) => {
      if (result.ok) {
        await client.cancelQueries({ queryKey: membershipKey });
        client.setQueryData(membershipKey, result.membership);
        void client.invalidateQueries({ queryKey: ["community-leaderboard", user?.id] });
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
      className="mx-auto my-4 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-border/80 bg-card text-card-foreground shadow-xl lg:my-8 lg:grid-cols-[1fr_1.12fr]"
    >
      <div className="border-b border-border/70 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent px-6 py-8 sm:p-9 lg:border-r lg:border-b-0 lg:p-10">
        <h2
          id="community-title"
          className="max-w-md text-3xl leading-[1.08] font-semibold tracking-tight sm:text-4xl xl:text-5xl"
        >
          Join the DSA Studio community
        </h2>
        <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground sm:text-base">
          Help more people get better at DSA. Start a practice group or make Studio better for the
          next learner.
        </p>

        <nav aria-label="Application role" className="mt-7 border-t border-border/70 sm:mt-9">
          {communityRoles.map((value) => {
            const { icon: Icon, description } = roleDetails[value];
            const joined = membership.data?.roles.some((entry) => entry.role === value);
            return (
              <Link
                key={value}
                to="/apply"
                search={{ role: value, ref, githubLink }}
                aria-current={role === value ? "page" : undefined}
                onClick={() => setValidation("")}
                className={cn(
                  "group grid grid-cols-[1.25rem_1fr_auto] items-start gap-3 border-b border-border/70 px-2 py-4 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  role === value ? "bg-primary/10" : "hover:bg-primary/5",
                )}
              >
                <Icon aria-hidden="true" className="mt-0.5 size-5 text-primary" />
                <span>
                  <span className="block font-semibold">
                    {communityRoleLabels[value]}
                    {joined && (
                      <span className="ml-2 text-xs font-medium text-primary">Joined</span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className={cn(
                    "mt-1 size-4 text-primary",
                    role !== value && "opacity-50 group-hover:opacity-100",
                  )}
                />
              </Link>
            );
          })}
        </nav>

        <Link
          to="/leaderboard"
          search={{ filter: "all", page: 1 }}
          className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <Trophy aria-hidden="true" className="size-4" /> Leaderboard
        </Link>
      </div>

      <div className="min-w-0 space-y-5 px-6 py-8 sm:p-9 lg:p-10">
        <div>
          <h3 className="text-2xl font-semibold tracking-tight">{label} application</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            You can join both tracks. Each has its own application.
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
          <div
            role={requestForRole && application.data?.ok ? "status" : undefined}
            className="flex items-start gap-3 border-y border-border/70 py-4"
          >
            <BadgeCheck aria-hidden="true" className="size-6 shrink-0 text-primary" />
            <div>
              <h4 className="font-semibold">You're a DSA Studio {label.toLowerCase()}</h4>
              <p className="mt-1 text-sm text-muted-foreground">
                Your badge is active on the community leaderboard.
              </p>
            </div>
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
          <form onSubmit={submit} className="space-y-4">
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
                className="min-h-28"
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
              Your name and response stay private. Members see your GitHub username, badges, and
              score.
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
