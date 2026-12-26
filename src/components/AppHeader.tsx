import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BarChart3,
  Folders,
  Tags,
  CircleHelp,
  Bookmark,
  Boxes,
  BookOpenCheck,
  ClipboardList,
  LayoutDashboard,
  LibraryBig,
  RotateCcw,
  Search,
  StickyNote,
  X,
} from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ThemeSelector } from "./ThemeSelector";
import { SoundscapeControl } from "./SoundscapeControl";
import { MiniGames } from "./arcade/MiniGames";
import { GitHubStarsButton } from "./GitHubStarsButton";
import { useGlobalSearch } from "@/lib/search-context";
import { UserMenu } from "@/components/auth/UserMenu";
import { TOPICS } from "@/data/problems";
import { findLibraryProblems } from "@/lib/problem-library";
import { GoProLink } from "@/components/GoProLink";

const quickLinks = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/practice", label: "Topic tracks", icon: BookOpenCheck },
  { to: "/problems", label: "Problem library", icon: LibraryBig },
  { to: "/visualizations", label: "Visualization Lab", icon: Boxes },
  { to: "/study", label: "Study sessions", icon: ClipboardList },
  { to: "/revision", label: "Revision", icon: RotateCcw },
  { to: "/bookmarks", label: "Bookmarks", icon: Bookmark },
  { to: "/notes", label: "Notes library", icon: StickyNote },
  { to: "/sheets", label: "My sheets", icon: Folders },
  { to: "/progress", label: "Progress", icon: BarChart3 },
  { to: "/pricing", label: "Pricing", icon: Tags },
  { to: "/help", label: "Help & Contact", icon: CircleHelp },
] as const;

const filterablePaths = new Set(["/", "/practice", "/revision", "/bookmarks", "/progress"]);
const searchableTopics = TOPICS.map((topic) => ({
  topic,
  searchable: [topic.name, topic.short, topic.description, topic.slug].map((text) =>
    text.toLowerCase(),
  ),
}));

function titleRank(title: string, normalized: string) {
  const name = title.toLowerCase();
  if (name === normalized) return 0;
  if (name.startsWith(normalized)) return 1;
  return name.includes(normalized) ? 2 : 3;
}

function WorkspaceSearch({ title }: { title: string }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { query, setQuery } = useGlobalSearch();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [isMac, setIsMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const canFilter = filterablePaths.has(pathname) || pathname.startsWith("/topics/");
  const term = value.trim();
  const resultsTerm = open ? term.toLowerCase() : "";
  const destinations = quickLinks.filter(({ label }) => label.toLowerCase().includes(resultsTerm));
  const { topics, problems } = useMemo(() => {
    if (!open || !resultsTerm) return { topics: [], problems: [] };
    return {
      topics: searchableTopics
        .filter(({ searchable }) => searchable.some((text) => text.includes(resultsTerm)))
        .slice(0, 4)
        .map(({ topic }) => topic),
      problems: findLibraryProblems({ q: resultsTerm })
        .map((entry) => ({ entry, rank: titleRank(entry.problem.title, resultsTerm) }))
        .sort((a, b) => a.rank - b.rank)
        .slice(0, 6)
        .map(({ entry }) => entry),
    };
  }, [open, resultsTerm]);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.userAgent));
    function onShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"]'))
        return;
      const target = event.target;
      const editing =
        target instanceof HTMLElement &&
        (target.isContentEditable || Boolean(target.closest("input, textarea, select")));
      const commandKey = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      const slash =
        event.key === "/" && !editing && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (commandKey || slash) {
        event.preventDefault();
        setValue("");
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setValue("");
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="size-8 shrink-0 gap-2 px-0 text-muted-foreground sm:size-10 xl:w-48 xl:justify-start xl:px-2.5 2xl:w-64"
          aria-label="Search workspace"
          aria-keyshortcuts={isMac ? "Meta+K /" : "Control+K /"}
        >
          <Search aria-hidden="true" className="size-4" />
          <span className="hidden flex-1 text-left xl:inline">Search workspace</span>
          <kbd className="hidden shrink-0 rounded border bg-muted px-1.5 py-0.5 text-xs 2xl:inline">
            {isMac ? "⌘ K" : "Ctrl K"}
          </kbd>
        </Button>
      </DialogTrigger>
      <DialogContent
        className="gap-0 overflow-hidden bg-card p-0 text-foreground sm:p-0 [&>button:last-child]:right-3 [&>button:last-child]:top-3"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
      >
        <DialogTitle className="sr-only">Search workspace</DialogTitle>
        <DialogDescription className="sr-only">
          Find a topic or problem, or jump to a workspace page.
        </DialogDescription>
        <Command shouldFilter={false} loop>
          <CommandInput
            ref={inputRef}
            value={value}
            onValueChange={setValue}
            maxLength={100}
            aria-label="Search problems and topics"
            placeholder="Search problems and topics"
            className="h-12 pr-9 text-base sm:text-sm"
          />
          <CommandList className="max-h-[min(65dvh,26rem)] p-2" label="Workspace search results">
            {destinations.length > 0 && (
              <CommandGroup heading="Go to">
                {destinations.map(({ to, label, icon: Icon }) => (
                  <CommandItem
                    key={to}
                    value={label}
                    onSelect={() => {
                      setOpen(false);
                      void navigate({ to });
                    }}
                  >
                    <Icon aria-hidden="true" /> {label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {topics.length > 0 && (
              <CommandGroup heading="Topics">
                {topics.map((topic) => (
                  <CommandItem
                    key={topic.slug}
                    value={`topic:${topic.slug}`}
                    onSelect={() => {
                      setOpen(false);
                      setQuery("");
                      void navigate({ to: "/topics/$slug", params: { slug: topic.slug } });
                    }}
                  >
                    <BookOpenCheck aria-hidden="true" />
                    <span className="min-w-0 truncate">{topic.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {problems.length > 0 && (
              <CommandGroup heading="Problems">
                {problems.map(({ problem, placement }) => (
                  <CommandItem
                    key={problem.id}
                    value={`problem:${problem.id}`}
                    className="items-start"
                    onSelect={() => {
                      setOpen(false);
                      void navigate({ to: "/problems", search: { problem: problem.id } });
                    }}
                  >
                    <LibraryBig aria-hidden="true" className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="block truncate">{problem.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {placement.topicName} · {problem.difficulty}
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {resultsTerm &&
              destinations.length === 0 &&
              topics.length === 0 &&
              problems.length === 0 && (
                <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
                  No workspace results found.
                </p>
              )}
            {term && (
              <CommandGroup heading="Search actions">
                <CommandItem
                  value="search-library"
                  onSelect={() => {
                    setOpen(false);
                    void navigate({ to: "/problems", search: { q: term } });
                  }}
                >
                  <ArrowUpRight aria-hidden="true" /> Search the problem library
                </CommandItem>
                {canFilter && (
                  <CommandItem
                    value="filter-page"
                    onSelect={() => {
                      setQuery(term);
                      setOpen(false);
                    }}
                  >
                    <Search aria-hidden="true" /> Filter this page
                  </CommandItem>
                )}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
      {canFilter && query && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setQuery("")}
          aria-label={`Clear ${title} filter: ${query}`}
          className="order-last min-w-0 max-w-full justify-start max-sm:basis-full"
        >
          <span className="truncate">Filter: {query}</span>
          <X aria-hidden="true" className="size-4" />
        </Button>
      )}
    </Dialog>
  );
}

export function AppHeader({ title }: { title: string }) {
  return (
    <>
      <header className="sticky top-[var(--workspace-top-inset)] z-30 grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1 gap-y-1.5 rounded-xl border border-border/70 bg-card p-1.5 shadow-sm backdrop-blur-xl sm:gap-2 sm:p-2 sm:px-3 @min-[40rem]:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
        <SidebarTrigger className="size-8 shrink-0 sm:size-10 md:hidden" title="Toggle sidebar" />
        <h1 className="col-start-2 row-start-1 min-w-0 truncate text-sm font-semibold tracking-tight sm:text-base">
          {title}
        </h1>
        <div className="col-span-full row-start-2 flex min-w-0 flex-wrap items-center gap-1 border-t pt-1.5 @min-[40rem]:col-span-1 @min-[40rem]:col-start-3 @min-[40rem]:row-start-1 @min-[40rem]:justify-end @min-[40rem]:border-t-0 @min-[40rem]:pt-0">
          <WorkspaceSearch title={title} />
          <MiniGames />
          <SoundscapeControl />
          <ThemeSelector />
          <div className="hidden xl:block">
            <GitHubStarsButton />
          </div>
          <GoProLink />
        </div>
        <div className="col-start-3 row-start-1 @min-[40rem]:col-start-4">
          <UserMenu />
        </div>
      </header>
    </>
  );
}
