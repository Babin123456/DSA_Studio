import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { PlatformBadge } from "@/components/PlatformBadge";
import { StudioLogo } from "@/components/StudioLogo";
import { getProblem } from "@/data/problems";
import { shareTokenSchema } from "@/lib/sheets";
import { getSharedSheet } from "@/lib/sheets.functions";
import { GoProLink } from "@/components/GoProLink";
import { MissingPageRecovery } from "@/components/MissingPageRecovery";

export const Route = createFileRoute("/s/$token")({
  loader: async ({ params }) => {
    const token = shareTokenSchema.safeParse(params.token);
    if (!token.success) throw notFound();
    const sheet = await getSharedSheet({ data: token.data });
    if (!sheet) throw notFound();
    return sheet;
  },
  headers: () => ({
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  }),
  head: () => ({
    meta: [
      { title: "Shared Practice Sheet | DSA Studio" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: SharedSheet,
  notFoundComponent: () => (
    <MissingPageRecovery
      mode="not-found"
      pathname="/s/unavailable"
      titleOverride="Sheet unavailable"
      descriptionOverride="Check the link with the person who shared it, or browse public practice problems below."
    />
  ),
  errorComponent: ({ error, reset }) => <SharedSheetError error={error} reset={reset} />,
});

function SharedSheetError({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  return (
    <MissingPageRecovery
      mode="error"
      pathname="/s/error"
      error={error}
      onRetry={() => {
        router.invalidate();
        reset();
      }}
      titleOverride="Could not load this sheet"
    />
  );
}

function SharedSheet() {
  const { title, description, problemIds } = Route.useLoaderData();
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-8">
      <header className="rounded-xl border border-border bg-card p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <StudioLogo className="size-8 rounded-md bg-background object-contain" />
            DSA Studio shared sheet
          </p>
          <GoProLink />
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere] text-muted-foreground">
            {description}
          </p>
        )}
      </header>
      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {problemIds.map((id, index) => {
          const problem = getProblem(id);
          return (
            <li
              key={`${id}:${index}`}
              className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm sm:px-6"
            >
              <span className="w-6 text-muted-foreground">{index + 1}.</span>
              {problem ? (
                <>
                  <a
                    href={problem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold hover:text-primary"
                  >
                    <span className="[overflow-wrap:anywhere]">{problem.title}</span>
                    <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                  </a>
                  <DifficultyBadge difficulty={problem.difficulty} />
                  <PlatformBadge platform={problem.platform} />
                </>
              ) : (
                <span className="text-muted-foreground">
                  This problem is no longer in the catalog.
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </main>
  );
}
