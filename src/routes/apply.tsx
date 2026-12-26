import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, CodeXml, Copy, Megaphone, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OAuthSignInButtons } from "@/components/auth/OAuthSignInButtons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { communityMembershipKey, useCommunityMembership } from "@/hooks/useCommunityMembership";
import { cn } from "@/lib/utils";
import {
  communityApplication,
  communityRole,
  communityRoleLabels,
  communityRoles,
  referralCode,
  type CommunityRole,
} from "@/lib/community";
import { submitCommunityApplication } from "@/lib/community.functions";

const roleDetails = {
  ambassador: {
    icon: Megaphone,
    description: "Introduce learners to DSA Studio and help them build a practice habit.",
    prompt: "Who would you reach, and what would you do to help them get started?",
  },
  contributor: {
    icon: CodeXml,
    description: "Improve DSA Studio through code, issue reports, documentation, or the catalog.",
    prompt: "What would you like to improve, and what would you tackle first?",
  },
} as const;

export const Route = createFileRoute("/apply")({
  validateSearch: (search: Record<string, unknown>): { role: CommunityRole; ref?: string } => ({
    role: communityRole.catch("ambassador").parse(search.role),
    ref: referralCode.optional().catch(undefined).parse(search.ref),
  }),
  head: () => ({ meta: [{ title: "Join the community | DSA Studio" }] }),
  component: ApplyPage,
});

function ApplyPage() {
  const { role, ref } = Route.useSearch();
  const { user, isAuthenticated } = useAuth();
  const client = useQueryClient();
  const membershipKey = communityMembershipKey(user?.id);
  const membership = useCommunityMembership();
  const application = useMutation({
    mutationFn: submitCommunityApplication,
    onSuccess: (result) => {
      if (result.ok) {
        client.setQueryData(membershipKey, result.membership);
        void client.invalidateQueries({ queryKey: membershipKey });
        void client.invalidateQueries({ queryKey: ["community-leaderboard", user?.id] });
      }
    },
  });
  const [validation, setValidation] = useState("");
  const next = "/apply?" + new URLSearchParams(ref ? { role, ref } : { role });
  const accepted = membership.data?.roles.find((entry) => entry.role === role);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const parsed = communityApplication.safeParse({
      role,
      name: fields.get("name"),
      github: fields.get("github"),
      impact: fields.get("impact"),
      referral: ref,
    });
    if (!parsed.success) {
      setValidation(
        "Enter your name, verified GitHub username, and at least 30 characters about your plans.",
      );
      return;
    }
    setValidation("");
    application.mutate({ data: parsed.data });
  }

  return (
    <AppShell title="Community application">
      <section className="mx-auto w-full max-w-4xl space-y-5 pb-10">
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Join the DSA Studio community
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Apply as an ambassador, a contributor, or both. If you already have a merged pull
                request or a completed issue, sign in with that GitHub account to claim your
                contributor badge.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link to="/leaderboard" search={{ filter: "all", page: 1 }}>
                <Trophy aria-hidden="true" /> Leaderboard
              </Link>
            </Button>
          </div>
        </div>

        <nav aria-label="Application role" className="grid gap-3 sm:grid-cols-2">
          {communityRoles.map((value) => {
            const { icon: Icon, description } = roleDetails[value];
            return (
              <Link
                key={value}
                to="/apply"
                search={{ role: value, ref }}
                aria-current={role === value ? "page" : undefined}
                onClick={() => {
                  setValidation("");
                  application.reset();
                }}
                className={cn(
                  "flex items-start gap-3 rounded-xl border bg-card p-4 hover:border-primary",
                  role === value ? "border-primary" : "border-border",
                )}
              >
                <span className="rounded-lg bg-primary/10 p-2 text-primary">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span>
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {communityRoleLabels[value]}
                    {membership.data?.roles.some((entry) => entry.role === value) && (
                      <span className="inline-flex items-center gap-1 text-xs text-primary">
                        <BadgeCheck aria-hidden="true" className="size-4" /> Accepted
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">{description}</span>
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-8">
          {!isAuthenticated ||
          (membership.data && !membership.data.verifiedGithubLogin && !accepted) ? (
            <div className="max-w-sm space-y-3">
              <h3 className="text-lg font-semibold">Verify your GitHub account</h3>
              <p className="text-sm text-muted-foreground">
                Sign in with GitHub so your repository activity can count toward your score.
              </p>
              <OAuthSignInButtons next={next} githubOnly />
            </div>
          ) : membership.isError && !membership.data ? (
            <div className="space-y-3">
              <p role="alert">We couldn’t load your membership.</p>
              <Button variant="outline" onClick={() => void membership.refetch()}>
                Try again
              </Button>
            </div>
          ) : !membership.data ? (
            <p role="status">Loading your membership…</p>
          ) : accepted ? (
            <div className="flex items-start gap-3">
              <BadgeCheck aria-hidden="true" className="size-8 shrink-0 text-primary" />
              <div>
                <h3 className="text-lg font-semibold">
                  Accepted as a DSA Studio {communityRoleLabels[role]}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Your {communityRoleLabels[role].toLowerCase()} badge is active.
                </p>
              </div>
            </div>
          ) : (
            <form key={role} onSubmit={submit} className="space-y-5">
              <div className="flex flex-col gap-1.5">
                <h3 className="text-lg font-semibold">{communityRoleLabels[role]} application</h3>
                <p className="text-sm text-muted-foreground">
                  Your name and response are kept in your application. Members see your GitHub
                  username, badges, and score.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="applicant-name">Name</Label>
                  <Input
                    id="applicant-name"
                    name="name"
                    autoComplete="name"
                    defaultValue={user?.name ?? ""}
                    minLength={2}
                    maxLength={100}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="applicant-github">GitHub username</Label>
                  <Input
                    id="applicant-github"
                    name="github"
                    defaultValue={membership.data.verifiedGithubLogin ?? ""}
                    maxLength={39}
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="applicant-impact">{roleDetails[role].prompt}</Label>
                <Textarea
                  id="applicant-impact"
                  name="impact"
                  className="min-h-28"
                  aria-describedby="impact-length"
                  minLength={30}
                  maxLength={1800}
                  required
                />
                <p id="impact-length" className="text-xs text-muted-foreground">
                  30 to 1,800 characters
                </p>
              </div>
              {(validation || application.isError || application.data?.ok === false) && (
                <p role="alert" className="text-sm text-destructive">
                  {validation ||
                    (application.data?.ok === false
                      ? application.data.message
                      : "Your application could not be saved. Try again.")}
                </p>
              )}
              <Button type="submit" disabled={application.isPending}>
                {application.isPending ? "Submitting…" : "Submit application"}{" "}
                <ArrowRight aria-hidden="true" />
              </Button>
            </form>
          )}
        </div>
        {membership.data?.referralCode && <ReferralCard code={membership.data.referralCode} />}
      </section>
    </AppShell>
  );
}

function ReferralCard({ code }: { code: string }) {
  const path = "/apply?" + new URLSearchParams({ ref: code });
  const url = typeof window === "undefined" ? path : new URL(path, window.location.origin).href;
  const [copyStatus, setCopyStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Referral link copied.");
    } catch {
      setCopyStatus("Select the link to copy it manually.");
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h3 className="font-semibold">Your program referral link</h3>
      <p className="text-sm text-muted-foreground">
        Earn points when someone uses your link to join the program for the first time.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label="Your program referral link"
          value={url}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button type="button" variant="outline" onClick={() => void copy()}>
          <Copy aria-hidden="true" /> Copy link
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {copyStatus}
      </p>
    </div>
  );
}
