import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, Bug, CircleHelp, ExternalLink, HardDriveDownload, LifeBuoy } from "lucide-react";
import { AppShell } from "@/components/AppShell";

const ISSUES_URL = "https://github.com/KanishJebaMathewM/DSA_Studio/issues/new";
const DISCORD_URL = "https://discord.gg/7MhyE48Au";

const questions = [
  {
    question: "Where does my practice progress go?",
    answer:
      "As a guest, completed problems, bookmarks, revision flags, and problem notes are saved in this browser. When you sign in, account progress is stored with a cloud sync process and an account-specific browser cache. Offline changes may sync once you reconnect. If you restore a backup as a guest and then sign in online, guest records can migrate automatically after cloud sync succeeds, but only when the account has no cloud progress and has not already migrated guest progress. Browser storage must also allow saving the migration marker.",
  },
  {
    question: "What does a Progress backup restore?",
    answer:
      "The Progress export includes practice progress, bookmarks, revision flags, and problem-specific notes and boards. Import is available in guest mode from the Progress page: choose Merge or Replace. Signed-in users can export their progress, but importing a Progress file is not available in signed-in mode.",
  },
  {
    question: "Are my personal Notes Library pages included?",
    answer:
      "No. Personal Notes Library items—including notes, boards, and supported attachments—have their own Export backup and Import backup controls in Notes Library. They remain in this browser. Use that separate archive to restore your personal notes.",
  },
  {
    question: "Where are my custom Pocket Earth scenes?",
    answer:
      "Custom scenes are saved in this browser's local storage. An in-progress scene draft uses session storage. They are not included in Progress or personal Notes Library backups, and they do not automatically sync between devices. Open the custom scene editor to export a scene JSON file. You can import that file on another device and save it there.",
  },
  {
    question: "Why didn't restoring Progress bring back my notes or scene?",
    answer:
      "For example, suppose you complete 20 problems, write a personal Notes Library page, and save a Pocket Earth scene. Importing your Progress JSON can restore the problem records (in guest mode), but not the personal page or custom scene. Restore the separate Notes Library archive and import the scene JSON file to recover those items.",
  },
  {
    question: "What if browser storage is blocked, full, or cleared?",
    answer:
      "Allow site storage if your browser offers that setting, then try again. Private browsing, clearing site data, or switching devices may remove browser-only data. Some progress changes may work temporarily in memory when storage is unavailable, but they may not survive a refresh. Export backups and saved scenes to files while the relevant controls work, and retain those files somewhere safe. An unsaved scene draft or notes that were never exported may not be recoverable.",
  },
  {
    question: "Are profiles public?",
    answer:
      "Profiles can be shared through a public profile link. Be mindful of any profile details you choose to make visible. Your private notes and browser-local custom scenes are not published by the profile link.",
  },
];

export const Route = createFileRoute("/help")({
  head: () => ({
    meta: [
      { title: "Help & Contact — DSA Studio" },
      {
        name: "description",
        content: "Help with DSA Studio progress backups, notes, custom scenes, profiles and support.",
      },
    ],
  }),
  component: HelpPage,
});

function HelpPage() {
  return (
    <AppShell title="Help & Contact">
      <div className="mx-auto w-full max-w-4xl space-y-6 pb-12">
        <header className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm sm:p-8">
          <div className="mb-3 flex items-center gap-3">
            <CircleHelp aria-hidden="true" className="size-7 text-primary" />
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Help & Contact</h2>
          </div>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Find out where your learning data is stored, what each backup restores,
            and how to ask for help. This page is available without signing in.
          </p>
        </header>

        <section aria-labelledby="backup-heading" className="space-y-4">
          <h3 id="backup-heading" className="flex items-center gap-2 text-xl font-semibold">
            <HardDriveDownload aria-hidden="true" className="size-5" />
            Backups at a glance
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-xl border border-border/70 bg-card p-4">
              <h4 className="font-semibold">Progress</h4>
              <p className="mt-2 text-sm text-muted-foreground">
                Practice records, bookmarks, revision flags, and problem-specific notes/boards.
              </p>
              <Link
                to="/progress"
                className="mt-3 inline-block rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Progress page
              </Link>
            </article>
            <article className="rounded-xl border border-border/70 bg-card p-4">
              <h4 className="font-semibold">Personal Notes Library</h4>
              <p className="mt-2 text-sm text-muted-foreground">
                A separate archive for personal notes, boards and supported attachments.
              </p>
              <Link
                to="/notes"
                className="mt-3 inline-block rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Notes Library
              </Link>
            </article>
            <article className="rounded-xl border border-border/70 bg-card p-4">
              <h4 className="font-semibold">Pocket Earth scenes</h4>
              <p className="mt-2 text-sm text-muted-foreground">
                Browser-local scenes, exported and imported individually as JSON files.
              </p>
              <Link
                to="/visualizations/custom"
                className="mt-3 inline-block rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Custom scene editor
              </Link>
            </article>
          </div>
        </section>

        <section aria-labelledby="faq-heading" className="space-y-3">
          <h3 id="faq-heading" className="flex items-center gap-2 text-xl font-semibold">
            <BookOpen aria-hidden="true" className="size-5" />
            Frequently asked questions
          </h3>
          <div className="space-y-3">
            {questions.map(({ question, answer }) => (
              <details
                key={question}
                className="group rounded-xl border border-border/70 bg-card p-4 open:border-primary/40"
              >
                <summary className="cursor-pointer rounded-sm font-semibold marker:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                  {question}
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="support-heading"
          className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6"
        >
          <h3 id="support-heading" className="flex items-center gap-2 text-xl font-semibold">
            <LifeBuoy aria-hidden="true" className="size-5" />
            Get help or report a bug
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            For now, use GitHub issues to report a bug or request an improvement, or ask the community on Discord.
            Include your browser, what you expected, and steps to reproduce. Do not share passwords,
            private notes or personal data in public reports.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <a
              href={ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Bug aria-hidden="true" className="size-4" /> Report on GitHub <ExternalLink aria-hidden="true" className="size-4" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <a
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Ask on Discord <ExternalLink aria-hidden="true" className="size-4" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
