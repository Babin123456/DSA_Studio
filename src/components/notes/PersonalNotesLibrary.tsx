import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Download,
  FilePlus2,
  NotebookPen,
  Paperclip,
  PenTool,
  Search,
  Upload,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  getPersonalNote,
  listPersonalNotes,
  restorePersonalNoteCopies,
  type NoteDraft,
  type NoteSummary,
} from "@/lib/personal-notes";
import {
  createPersonalNotesBackup,
  PersonalNotesBackupLimitError,
  readPersonalNotesBackup,
} from "@/lib/personal-notes-backup";
import { PersonalNoteEditor } from "./PersonalNoteEditor";

export function PersonalNotesLibrary({ owner }: { owner: string }) {
  const [notes, setNotes] = useState<NoteSummary[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [version, setVersion] = useState(0);
  const [kindFilter, setKindFilter] = useState<NoteDraft["kind"] | "all">("all");
  const [hasAttachments, setHasAttachments] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [opening, setOpening] = useState(false);
  const [backupTask, setBackupTask] = useState<"export" | "read" | "restore" | null>(null);
  const [backupPreview, setBackupPreview] = useState<NoteDraft[] | null>(null);
  const importFile = useRef<HTMLInputElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<{ draft: NoteDraft; revision: number | null } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const newNote = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let current = true;
    void listPersonalNotes(owner).then(
      (items) => {
        if (current) setNotes(items);
      },
      () => {
        if (current) setLoadError("Couldn't open saved notes in this browser.");
      },
    );
    return () => {
      current = false;
    };
  }, [owner, version]);

  function start(kind: NoteDraft["kind"], button: HTMLButtonElement) {
    setStatus("");
    trigger.current = button;
    setEditor({
      draft: { id: crypto.randomUUID(), kind, title: "", text: "", attachments: [], strokes: [] },
      revision: null,
    });
  }

  async function open(note: NoteSummary, button: HTMLButtonElement) {
    trigger.current = button;
    setStatus("");
    setOpening(true);
    try {
      const saved = await getPersonalNote(owner, note.id);
      if (!saved) {
        setNotes((items) => items?.filter(({ id }) => id !== note.id) ?? null);
        setStatus("This item was deleted in another tab.");
        return;
      }
      setEditor({ draft: saved, revision: saved.revision });
    } catch {
      setStatus("Couldn't open this item. Try again.");
    } finally {
      setOpening(false);
    }
  }

  async function exportBackup() {
    setStatus("");
    setBackupTask("export");
    try {
      const file = await createPersonalNotesBackup(owner);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "dsa-studio-notes-backup.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus("Notes backup downloaded.");
    } catch (error) {
      setStatus(
        error instanceof PersonalNotesBackupLimitError
          ? error.message
          : "Couldn't export the notes backup. Try again.",
      );
    } finally {
      setBackupTask(null);
    }
  }

  async function previewBackup(file: File) {
    setStatus("");
    setBackupTask("read");
    try {
      setBackupPreview(await readPersonalNotesBackup(file));
    } catch (error) {
      const reason =
        error instanceof PersonalNotesBackupLimitError
          ? error.message
          : "This file isn't a valid DSA Studio notes backup.";
      setStatus(reason + " Your saved items are unchanged.");
    } finally {
      setBackupTask(null);
    }
  }

  async function restoreBackup() {
    if (!backupPreview?.length) return;
    setBackupTask("restore");
    try {
      const restored = await restorePersonalNoteCopies(owner, backupPreview);
      setNotes((items) => [...restored, ...(items ?? [])]);
      setStatus(
        restored.length === 1 ? "Restored 1 copy." : "Restored " + restored.length + " copies.",
      );
    } catch {
      setStatus("Couldn't restore the backup. Your saved items are unchanged.");
    } finally {
      setBackupPreview(null);
      setBackupTask(null);
    }
  }

  const term = query.trim().toLocaleLowerCase();
  const shown = notes?.filter(
    (note) =>
      (kindFilter === "all" || note.kind === kindFilter) &&
      (!hasAttachments || note.attachmentCount > 0) &&
      (note.title + " " + note.searchText).toLocaleLowerCase().includes(term),
  );
  const ready = notes !== null && !loadError && !opening && backupTask === null;

  return (
    <section aria-label="Personal notes and boards" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border/70 bg-card p-4 sm:p-5">
        <div className="grid gap-1">
          <h2 className="font-semibold">Personal workspace</h2>
          <p className="text-xs text-muted-foreground">
            Your notes and boards stay in this browser.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            ref={newNote}
            type="button"
            size="sm"
            disabled={!ready}
            onClick={(e) => start("note", e.currentTarget)}
          >
            <FilePlus2 aria-hidden="true" /> New note
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!ready}
            onClick={(e) => start("board", e.currentTarget)}
          >
            <PenTool aria-hidden="true" /> New board
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!ready || !notes?.length}
            onClick={() => void exportBackup()}
          >
            <Download aria-hidden="true" /> Export backup
          </Button>
          <Button
            ref={importButton}
            type="button"
            size="sm"
            variant="outline"
            disabled={!ready}
            onClick={() => importFile.current?.click()}
          >
            <Upload aria-hidden="true" /> Import backup
          </Button>
          <input
            ref={importFile}
            type="file"
            aria-label="Notes backup file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void previewBackup(file);
            }}
          />
        </div>
      </div>

      <Dialog
        open={backupPreview !== null}
        onOpenChange={(open) => {
          if (!open && backupTask !== "restore") setBackupPreview(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            importButton.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Review notes backup</DialogTitle>
            <DialogDescription>
              Restore these items as copies without replacing anything in your library.
            </DialogDescription>
          </DialogHeader>
          {backupPreview?.length ? (
            <ul aria-label="Items in backup" className="max-h-56 space-y-2 overflow-y-auto">
              {backupPreview.map((item) => (
                <li key={item.id} className="rounded-md border border-border p-2">
                  <p className="break-words text-sm font-medium">
                    {item.title.trim() ||
                      (item.kind === "board" ? "Untitled board" : "Untitled note")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {item.kind === "board" ? "Blackboard" : "Note"}
                    {item.attachments.length
                      ? " · " +
                        item.attachments.length +
                        (item.attachments.length === 1 ? " attachment" : " attachments")
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              This backup has no notes or blackboards.
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={backupTask === "restore"}
              onClick={() => setBackupPreview(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!backupPreview?.length || backupTask === "restore"}
              onClick={() => void restoreBackup()}
            >
              {backupTask === "restore" ? "Restoring…" : "Restore copies"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-card p-3">
          <p role="alert" className="text-sm">
            {loadError}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLoadError("");
              setVersion(version + 1);
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {!notes && !loadError && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading personal notes…
        </p>
      )}
      {notes?.length === 0 && (
        <EmptyState
          title="No personal notes yet"
          description="Create a note for an idea or open a board to work it out by hand."
        />
      )}
      {notes && notes.length > 0 && (
        <>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="bg-card pl-9"
              aria-label="Search personal notes"
              placeholder="Search notes and boards"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <div role="group" aria-label="Item type" className="flex gap-1">
              {(["all", "note", "board"] as const).map((kind) => (
                <Button
                  key={kind}
                  type="button"
                  size="sm"
                  variant={kindFilter === kind ? "default" : "outline"}
                  aria-pressed={kindFilter === kind}
                  onClick={() => setKindFilter(kind)}
                >
                  {{ all: "All", note: "Notes", board: "Blackboards" }[kind]}
                </Button>
              ))}
            </div>
            <label className="flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                checked={hasAttachments}
                onChange={(e) => setHasAttachments(e.target.checked)}
              />
              Has attachments
            </label>
            <p aria-live="polite" className="text-muted-foreground sm:ml-auto">
              {shown?.length} of {notes.length} {notes.length === 1 ? "item" : "items"}
            </p>
            {(query || kindFilter !== "all" || hasAttachments) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setKindFilter("all");
                  setHasAttachments(false);
                  setQuery("");
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
          {shown?.length === 0 ? (
            <EmptyState title="No matching notes or boards" />
          ) : (
            <ul aria-label="Saved personal notes" className="grid gap-3 sm:grid-cols-2">
              {shown?.map((note) => (
                <li key={note.id} className="min-w-0">
                  <button
                    type="button"
                    disabled={opening}
                    onClick={(e) => void open(note, e.currentTarget)}
                    className="group grid h-full w-full cursor-pointer gap-3 rounded-xl border border-border/70 bg-card p-4 text-left shadow-xs transition-colors hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                        {note.kind === "board" ? (
                          <PenTool aria-hidden="true" className="size-4" />
                        ) : (
                          <NotebookPen aria-hidden="true" className="size-4" />
                        )}
                      </span>
                      <span
                        className="min-w-0 flex-1 truncate text-sm font-semibold"
                        title={note.title}
                      >
                        {note.title}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                      />
                    </span>
                    {note.preview && (
                      <span className="line-clamp-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                        {note.preview}
                      </span>
                    )}
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <time dateTime={new Date(note.updatedAt).toISOString()}>
                        {new Date(note.updatedAt).toLocaleDateString()}
                      </time>
                      {note.hasBoard && (
                        <span className="inline-flex items-center gap-1">
                          <PenTool aria-hidden="true" className="size-3" /> Blackboard
                        </span>
                      )}
                      {note.attachmentCount > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Paperclip aria-hidden="true" className="size-3" /> {note.attachmentCount}{" "}
                          {note.attachmentCount === 1 ? "file" : "files"}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {editor && (
        <PersonalNoteEditor
          owner={owner}
          initial={editor.draft}
          revision={editor.revision}
          onClose={() => setEditor(null)}
          restoreFocus={() => {
            if (trigger.current?.isConnected) trigger.current.focus();
            else newNote.current?.focus();
          }}
          onSave={(saved) => {
            setNotes((items) => [saved, ...(items ?? []).filter(({ id }) => id !== saved.id)]);
            setEditor(null);
            setStatus(saved.kind === "board" ? "Board saved." : "Note saved.");
          }}
          onDelete={(deletedId) => {
            setNotes((items) => items?.filter(({ id }) => id !== deletedId) ?? []);
            setEditor(null);
            setStatus("Item deleted.");
          }}
        />
      )}
    </section>
  );
}
