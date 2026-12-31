import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  ExternalLink,
  Link2,
  ListPlus,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { getProblem, UNIQUE_PROBLEM_IDS } from "@/data/problems";
import {
  deleteSheet,
  listSheets,
  publishSheet,
  revokeSheet,
  saveSheet,
} from "@/lib/sheets.functions";
import { MAX_SHEET_PROBLEMS, sheetAlias, type SavedSheet } from "@/lib/sheets";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import {
  buildSheetStudySession,
  loadStudySession,
  storeStudySession,
  type StudySession,
} from "@/lib/study-session";

export const Route = createFileRoute("/_authenticated/sheets")({
  loader: () => listSheets(),
  // The page copies loader data into state, so a cached list could bring back a deleted sheet.
  gcTime: 0,
  head: () => ({ meta: [{ title: "My Sheets | DSA Studio" }] }),
  component: SheetsPage,
  pendingComponent: SheetPending,
  errorComponent: SheetUnavailable,
});

function SheetPending() {
  return (
    <AppShell title="My Sheets">
      <div className="mx-auto w-full max-w-6xl space-y-4" aria-busy="true">
        <p role="status" className="text-sm text-muted-foreground">
          Loading your saved sheets…
        </p>
        <div
          aria-hidden="true"
          className="grid gap-4 lg:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]"
        >
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    </AppShell>
  );
}

function SheetUnavailable() {
  const router = useRouter();
  return (
    <AppShell title="My Sheets">
      <section className="mx-auto w-full max-w-6xl space-y-3 rounded-xl border border-border bg-card p-5 sm:p-7">
        <h1 className="text-xl font-semibold">Couldn’t load your sheets</h1>
        <p className="text-sm text-muted-foreground">
          Try refreshing the list. Your saved sheets are kept in your account.
        </p>
        <Button type="button" variant="outline" onClick={() => void router.invalidate()}>
          Retry loading sheets
        </Button>
      </section>
    </AppShell>
  );
}

const SHEET_STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Draft" },
] as const;

type SheetStatusFilter = (typeof SHEET_STATUS_FILTERS)[number]["value"];

function SheetsPage() {
  const data = Route.useLoaderData();
  const [sheets, setSheets] = useState(data);
  const [selected, setSelected] = useState<string | null>(data[0]?.id ?? null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [listQuery, setListQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SheetStatusFilter>("all");
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const active = sheets.find((sheet) => sheet.id === selected);
  const normalizedListQuery = listQuery.trim().toLowerCase();
  const visibleSheets = sheets.filter((sheet) => {
    if (statusFilter === "published" && !sheet.publishedAt) return false;
    if (statusFilter === "draft" && sheet.publishedAt) return false;
    if (normalizedListQuery && !sheet.title.toLowerCase().includes(normalizedListQuery)) {
      return false;
    }
    return true;
  });

  // Deleting removes the focused control, so move focus to the outcome.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  function select(id: string | null) {
    if (id === selected) return;
    if (dirty && !window.confirm("Discard unsaved changes to this draft?")) return;
    setNotice("");
    setDirty(false);
    setSelected(id);
  }

  function update(sheet: SavedSheet) {
    setSheets((previous) => [sheet, ...previous.filter((entry) => entry.id !== sheet.id)]);
    setSelected(sheet.id);
    setNotice("");
    setDirty(false);
  }

  function remove(sheet: SavedSheet) {
    const remaining = sheets.filter((entry) => entry.id !== sheet.id);
    setSheets(remaining);
    setSelected(remaining[0]?.id ?? null);
    setNotice(`Deleted “${sheet.title}”.`);
    setDirty(false);
  }

  return (
    <AppShell title="My Sheets">
      <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
        <header className="rounded-xl border border-border bg-card p-5 sm:p-7">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">My Sheets</h1>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Build a practice list from the catalog. Publish a snapshot for anyone with its link.
          </p>
        </header>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]">
          <aside
            aria-label="Saved sheets"
            className="space-y-3 rounded-xl border border-border bg-card p-4"
          >
            <Button
              type="button"
              variant="outline"
              className="w-full justify-start"
              disabled={busy || selected === null}
              onClick={() => select(null)}
            >
              <Plus aria-hidden="true" /> New sheet
            </Button>
            <p
              ref={noticeRef}
              role="status"
              tabIndex={-1}
              className="text-sm text-muted-foreground [overflow-wrap:anywhere] empty:hidden"
            >
              {notice}
            </p>
            {sheets.length === 0 && (
              <p className="text-sm text-muted-foreground">Your saved drafts appear here.</p>
            )}
            {sheets.length > 0 && (
              <>
                <div className="space-y-2">
                  <Input
                    type="search"
                    aria-label="Search saved sheets"
                    placeholder="Search saved sheets"
                    value={listQuery}
                    onChange={(e) => setListQuery(e.target.value)}
                  />
                  <div
                    role="group"
                    aria-label="Filter saved sheets by status"
                    className="flex flex-wrap gap-1"
                  >
                    {SHEET_STATUS_FILTERS.map((filter) => (
                      <Button
                        key={filter.value}
                        type="button"
                        size="sm"
                        variant={statusFilter === filter.value ? "secondary" : "ghost"}
                        aria-pressed={statusFilter === filter.value}
                        onClick={() => setStatusFilter(filter.value)}
                      >
                        {filter.label}
                      </Button>
                    ))}
                  </div>
                </div>
                {visibleSheets.length === 0 ? (
                  <div className="space-y-2 rounded-lg border border-border/70 p-3 text-sm">
                    <p className="text-muted-foreground">No saved sheets match these filters.</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setListQuery("");
                        setStatusFilter("all");
                      }}
                    >
                      Reset filters
                    </Button>
                  </div>
                ) : (
                  <div className="max-h-80 space-y-1 overflow-y-auto">
                    {visibleSheets.map((sheet) => (
                      <button
                        type="button"
                        key={sheet.id}
                        disabled={busy}
                        aria-pressed={selected === sheet.id}
                        onClick={() => select(sheet.id)}
                        className="block w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-hover aria-pressed:bg-primary/10"
                      >
                        <span className="block font-medium [overflow-wrap:anywhere]">
                          {sheet.title}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {sheet.problemIds.length} problems ·{" "}
                          {sheet.publishedAt ? "Link active" : "Draft"}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </aside>
          <SheetEditor
            key={selected ?? "new"}
            sheet={active}
            onUpdate={update}
            onDelete={remove}
            onDirty={setDirty}
            onBusy={(next) => {
              setBusy(next);
              // Clear first so deleting two sheets with the same title still announces both.
              if (next) setNotice("");
            }}
          />
        </div>
      </div>
    </AppShell>
  );
}

function SheetEditor({
  sheet,
  onUpdate,
  onDelete,
  onDirty,
  onBusy,
}: {
  sheet?: SavedSheet;
  onUpdate: (sheet: SavedSheet) => void;
  onDelete: (sheet: SavedSheet) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
}) {
  const navigate = useNavigate();
  const progress = useProgress();
  const { owner, ready } = useProgressAccess();
  const { user } = Route.useRouteContext();
  const studyTrigger = useRef<HTMLButtonElement>(null);
  const canUseAccountProgress = ready && owner === `account:${user.id}`;
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pendingStudy, setPendingStudy] = useState<StudySession | null>(null);
  const [title, setTitle] = useState(sheet?.title ?? "");
  const [description, setDescription] = useState(sheet?.description ?? "");
  const [ids, setIds] = useState(sheet?.problemIds ?? []);
  const [query, setQuery] = useState("");
  const [alias, setAlias] = useState("");
  const [url, setUrl] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const dirty = sheet
    ? title !== sheet.title ||
      description !== sheet.description ||
      ids.join("|") !== sheet.problemIds.join("|")
    : Boolean(title || description || ids.length);

  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  const term = query.trim().toLowerCase();
  const matches = term
    ? UNIQUE_PROBLEM_IDS.flatMap((id) => {
        const problem = getProblem(id);
        return problem?.title.toLowerCase().includes(term) && !ids.includes(id) ? [problem] : [];
      }).slice(0, 10)
    : [];

  function changeIds(next: string[]) {
    setIds(next);
  }

  function move(index: number, offset: number) {
    const destination = index + offset;
    const next = [...ids];
    [next[index], next[destination]] = [next[destination], next[index]];
    changeIds(next);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    onBusy(true);
    setError("");
    setFeedback("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const result = await saveSheet({
        data: { id: sheet?.id, updatedAt: sheet?.updatedAt, title, description, problemIds: ids },
      });
      onUpdate(result);
      setTitle(result.title);
      setDescription(result.description);
      setFeedback("Draft saved.");
    });
  }

  function openStudySession(session: StudySession) {
    if (!canUseAccountProgress) return;
    if (!storeStudySession(owner, session)) {
      setError("This browser could not store the study session. Allow site storage and try again.");
      return;
    }
    void navigate({ to: "/study", search: {} });
  }

  function study() {
    if (!sheet || dirty || !canUseAccountProgress) return;
    setError("");
    setFeedback("");
    const next = buildSheetStudySession(sheet, progress);
    if (!next) {
      setError("This sheet has no available problems to study.");
      return;
    }
    if (loadStudySession(owner)?.items.some((item) => item.status === "queued")) {
      setPendingStudy(next);
      return;
    }
    openStudySession(next);
  }

  function publish() {
    if (!sheet || dirty || !ids.length) return;
    if (
      sheet.publishedAt &&
      !window.confirm("Publish a new link? The previous link will stop working.")
    )
      return;
    void run(async () => {
      const result = await publishSheet({
        data: { id: sheet.id, updatedAt: sheet.updatedAt, alias: alias.trim() || undefined },
      });
      setUrl(new URL(`/s/${result.token}`, window.location.origin).href);
      onUpdate({ ...sheet, updatedAt: result.updatedAt, publishedAt: result.publishedAt });
      setFeedback("Published. Copy the link below.");
    });
  }

  function revoke() {
    if (!sheet || !window.confirm("Revoke the link? Anyone using it will lose access.")) return;
    void run(async () => {
      const updatedAt = await revokeSheet({ data: { id: sheet.id, updatedAt: sheet.updatedAt } });
      setUrl("");
      onUpdate({ ...sheet, updatedAt, publishedAt: null });
      setFeedback("Link revoked.");
    });
  }

  function confirmDelete() {
    if (!sheet || busy) return;
    void run(async () => {
      await deleteSheet({ data: { id: sheet.id, updatedAt: sheet.updatedAt } });
      onDelete(sheet);
    });
  }

  return (
    <section className="min-w-0 space-y-5 rounded-xl border border-border bg-card p-4 sm:p-6">
      <form onSubmit={save} className="space-y-4">
        <h2 className="text-lg font-semibold">{sheet ? "Edit draft" : "New sheet"}</h2>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <label className="grid gap-1.5 text-sm font-medium">
            Title
            <Input
              required
              maxLength={80}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
              }}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Description
            <Textarea
              rows={3}
              maxLength={600}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
              }}
            />
          </label>
          <div className="space-y-2">
            <label className="grid gap-1.5 text-sm font-medium">
              <span className="flex items-center gap-2">
                <Search aria-hidden="true" className="size-4" /> Find a problem
              </span>
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search the problem catalog"
              />
            </label>
            {term && (
              <ul className="divide-y rounded-lg border border-border">
                {matches.map((problem) => (
                  <li
                    key={problem.id}
                    className="flex items-center justify-between gap-2 p-2 text-sm"
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">{problem.title}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={ids.length >= MAX_SHEET_PROBLEMS}
                      aria-label={`Add ${problem.title}`}
                      onClick={() => changeIds([...ids, problem.id])}
                    >
                      <Plus />
                    </Button>
                  </li>
                ))}
                {!matches.length && (
                  <li className="p-2.5 text-sm text-muted-foreground">
                    No available problems match.
                  </li>
                )}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold">
              Selected problems ({ids.length}/{MAX_SHEET_PROBLEMS})
            </h3>
            {ids.length === 0 && (
              <p className="mt-1 text-sm text-muted-foreground">
                Add problems to publish this sheet.
              </p>
            )}
            <ol className="mt-2 divide-y">
              {ids.map((id, index) => {
                const problem = getProblem(id);
                return (
                  <li key={id} className="flex items-center gap-2 py-1.5 text-sm">
                    <span className="text-xs text-muted-foreground">{index + 1}.</span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      {problem?.title ?? id}
                    </span>
                    {problem && (
                      <span className="hidden sm:inline">
                        <DifficultyBadge difficulty={problem.difficulty} />
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={index === 0}
                      aria-label={`Move ${problem?.title ?? id} earlier`}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={index === ids.length - 1}
                      aria-label={`Move ${problem?.title ?? id} later`}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${problem?.title ?? id}`}
                      onClick={() => changeIds(ids.filter((item) => item !== id))}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ol>
          </div>
        </fieldset>
        <Button type="submit" disabled={busy || !title.trim() || !dirty}>
          <ListPlus /> Save draft
        </Button>
      </form>

      <section aria-labelledby="sheet-study" className="space-y-3 border-t border-border pt-4">
        <h2 id="sheet-study" className="text-lg font-semibold">
          Practice this sheet
        </h2>
        <p className="text-sm text-muted-foreground">
          {!sheet || !ids.length
            ? "Save a draft with at least one problem to start."
            : dirty
              ? "Save your changes to practice the updated sheet."
              : !canUseAccountProgress
                ? "Study sessions are available once your progress loads."
                : "Work through the saved order. Already solved problems come up for review."}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !sheet || dirty || !canUseAccountProgress || !ids.length}
          ref={studyTrigger}
          onClick={study}
        >
          <BookOpenCheck aria-hidden="true" /> Study this sheet
        </Button>
      </section>
      <AlertDialog
        open={pendingStudy !== null}
        onOpenChange={(open) => {
          if (!open) setPendingStudy(null);
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            studyTrigger.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the current study session?</AlertDialogTitle>
            <AlertDialogDescription>
              You have unfinished problems in this tab’s queue. Your saved solves, notes, and
              revision flags stay in your progress.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current session</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingStudy) openStudySession(pendingStudy);
              }}
            >
              Study this sheet
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <section aria-label="Share sheet" className="space-y-3 border-t border-border pt-4">
        <h2 className="text-lg font-semibold">Share by link</h2>
        <p className="text-sm text-muted-foreground">
          Anyone with the exact link can open the published snapshot. Later draft edits stay private
          until you publish again.
        </p>
        <label className="grid gap-1.5 text-sm font-medium">
          Link name <span className="sr-only">(optional)</span>
          <Input
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            maxLength={40}
            placeholder={sheetAlias(title)}
            disabled={busy}
            aria-describedby="sheet-link-hint"
          />
        </label>
        <p id="sheet-link-hint" className="text-xs text-muted-foreground">
          Optional. Use lowercase letters, numbers, and hyphens.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy || !sheet || dirty || !ids.length} onClick={publish}>
            <Link2 /> {sheet?.publishedAt ? "Publish new link" : "Publish link"}
          </Button>
          {sheet?.publishedAt && (
            <Button type="button" variant="outline" disabled={busy || dirty} onClick={revoke}>
              Revoke link
            </Button>
          )}
        </div>
        {sheet?.publishedAt && !url && (
          <p className="text-xs text-muted-foreground">
            A link is active. Publish a new link if you no longer have the original.
          </p>
        )}
        {url && (
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Share URL"
              value={url}
              readOnly
              onFocus={(event) => event.target.select()}
              className="min-w-0 flex-1"
            />
            <Button
              variant="outline"
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setFeedback("Link copied.");
                } catch {
                  setFeedback("Select the URL to copy it manually.");
                }
              }}
            >
              Copy
            </Button>
            <Button variant="ghost" asChild>
              <a href={url} target="_blank" rel="noopener noreferrer">
                Open <ExternalLink />
              </a>
            </Button>
          </div>
        )}
      </section>
      {sheet && (
        <section aria-labelledby="sheet-delete" className="space-y-3 border-t border-border pt-4">
          <h2 id="sheet-delete" className="text-lg font-semibold">
            Delete this sheet
          </h2>
          <p className="text-sm text-muted-foreground">
            Remove it from My Sheets. Any active share link stops working.
          </p>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            ref={deleteTrigger}
            onClick={() => {
              setError("");
              setFeedback("");
              setConfirmingDelete(true);
            }}
          >
            <Trash2 aria-hidden="true" /> Delete sheet
          </Button>
          <AlertDialog
            open={confirmingDelete}
            onOpenChange={(open) => {
              if (!busy) setConfirmingDelete(open);
            }}
          >
            <AlertDialogContent
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                deleteTrigger.current?.focus();
              }}
            >
              <AlertDialogHeader>
                <AlertDialogTitle className="[overflow-wrap:anywhere]">
                  Delete “{sheet.title}”?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {sheet.publishedAt
                    ? "Its share link will stop working for everyone who has it. "
                    : "It has no active share link. "}
                  {dirty && "Your unsaved changes will be lost too. "}
                  This can’t be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Keep sheet</AlertDialogCancel>
                {/* A plain button keeps the dialog open so a failed delete can be retried. */}
                <Button
                  type="button"
                  variant="destructive"
                  aria-disabled={busy}
                  onClick={confirmDelete}
                >
                  {busy ? "Deleting…" : "Delete sheet"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </section>
      )}
      {feedback && (
        <p role="status" className="text-sm text-muted-foreground">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
