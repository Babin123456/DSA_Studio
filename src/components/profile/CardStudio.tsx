import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  Upload,
  Trash2,
  Check,
  Globe,
  LockKeyhole,
  ChartNoAxesCombined,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  cardSchema,
  handleFor,
  names,
  palettes,
  type Card,
  type Platform,
} from "@/lib/studio-card";
import { fetchCardStats } from "@/lib/studio-card.functions";
import { ProfileCard } from "./ProfileCard";

type Props = {
  onSaved: (card: SavedCard) => void;
  onCancel: () => void;
  onSaving: (saving: boolean) => void;
  owner: string;
  name: string;
  stats: Card["stats"];
  liveLinks?: Card["links"];
};
export type SavedCard = { published: boolean; snapshot: Card; saved_at: string };

export function CardStudio(props: Props) {
  const query = useQuery({
    queryKey: ["studio-card", props.owner],
    enabled: typeof window !== "undefined",
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("studio_cards")
        .select("snapshot,published,saved_at")
        .eq("owner_id", props.owner)
        .maybeSingle();
      if (error) throw error;
      return data ? ({ ...data, snapshot: cardSchema.parse(data.snapshot) } as SavedCard) : null;
    },
  });
  if (query.isError)
    return (
      <div role="status">
        Profile cards are unavailable.{" "}
        <Button variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </div>
    );
  if (query.isPending) return <p role="status">Loading profile card…</p>;
  return <Editor {...props} initial={query.data ?? null} />;
}

async function avatar(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8000000)
    throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const size = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(
      bitmap,
      (bitmap.width - size) / 2,
      (bitmap.height - size) / 2,
      size,
      size,
      0,
      0,
      256,
      256,
    );
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    bitmap.close();
  }
}

function Editor({
  initial,
  name,
  stats,
  owner,
  liveLinks,
  onSaved,
  onCancel,
  onSaving,
}: Props & { initial: SavedCard | null }) {
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState("");
  const saved = initial;
  const [draft, set] = useState<Card>(
    initial
      ? {
          ...initial.snapshot,
          links: initial.snapshot.links.map(
            (item) =>
              liveLinks?.find(({ site, handle }) => site === item.site && handle === item.handle) ??
              item,
          ),
        }
      : {
          name: name.slice(0, 50),
          tagline: "",
          palette: "Studio",
          photo: "",
          links: [],
          stats: { solved: 0, total: 0, currentStreak: 0, longestStreak: 0, activeDays: 0 },
        },
  );
  const [busy, start] = useState(false);
  const [feedback, tell] = useState("");
  const [changed, mark] = useState<Platform[]>([]);
  const [unavailable, report] = useState<Platform[]>([]);
  const [fetching, loading] = useState(false);
  const invalid = draft.links.filter((x) => !handleFor(x.site, x.handle));

  const card = {
    ...draft,
    stats,
    links: draft.links.map((item) => ({ ...item, handle: handleFor(item.site, item.handle) })),
  };
  function change(patch: Partial<Card>) {
    tell("");
    set({ ...draft, ...patch });
  }
  function setHandle(site: Platform, handle: string) {
    const links = draft.links.filter((item) => item.site !== site);
    if (handle.trim()) links.push({ site, handle, value: null, stars: null });
    links.sort((a, b) => names.indexOf(a.site) - names.indexOf(b.site));
    change({ links });
    report(unavailable.filter((x) => x !== site));
    mark([...changed.filter((x) => x !== site), ...(handle.trim() ? [site] : [])]);
  }
  async function refresh() {
    if (invalid.length || !card.links.length || fetching) return;
    loading(true);
    try {
      const results = await fetchCardStats({
        data: card.links.map(({ site, handle }) => ({ site, handle })),
      });
      change({ links: card.links.map((item, i) => results[i] ?? item) });
      report(card.links.filter((_, i) => !results[i]).map((item) => item.site));
      mark([]);
    } catch {
      tell("Unable to fetch profiles. Check your connection and try again.");
    } finally {
      loading(false);
    }
  }
  async function run(action: () => Promise<void>, error: string) {
    start(true);
    onSaving(true);
    tell("");
    try {
      await action();
    } catch {
      tell(error);
    } finally {
      start(false);
      onSaving(false);
    }
  }
  function save(published: boolean, withdraw = false) {
    void run(async () => {
      const snapshot = withdraw ? saved?.snapshot : card;
      const check = cardSchema.safeParse(snapshot);
      if (!check.success) {
        tell("Check your display name and profile IDs.");
        return;
      }
      const { data, error } = await getSupabaseBrowserClient()
        .from("studio_cards")
        .upsert({ owner_id: owner, published, snapshot: check.data }, { onConflict: "owner_id" })
        .select("saved_at")
        .single();
      if (error) throw error;
      onSaved({ ...data, published, snapshot: check.data });
    }, "Could not save the card. Try again.");
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          {saved?.published ? (
            <>
              <Globe size={14} /> Public
            </>
          ) : (
            <>
              <LockKeyhole size={14} /> Private
            </>
          )}
        </span>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="min-w-0 space-y-4">
          <ProfileCard card={card} />
          {saved?.published && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || fetching}
              onClick={() => save(false, true)}
            >
              Make private
            </Button>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          <fieldset disabled={busy || fetching} className="min-w-0 space-y-4 text-sm">
            <div className="space-y-3">
              <h3 className="font-semibold">Coding profiles</h3>
              <p className="text-xs text-muted-foreground">
                Enter just your public IDs. Leave unused platforms blank. CodeChef ratings come from
                the community API at codechef-api.vercel.app.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {names.map((site) => {
                  const item = draft.links.find((link) => link.site === site);
                  const bad = item && !handleFor(site, item.handle);
                  return (
                    <label className="min-w-0 space-y-1" key={site}>
                      <span className="flex items-center justify-between gap-1 text-xs font-medium">
                        {site}
                        {item &&
                          !changed.includes(site) &&
                          !unavailable.includes(site) &&
                          item.value !== null && (
                            <Check aria-label="Loaded" className="size-4 text-success" />
                          )}
                      </span>
                      <Input
                        aria-label={site + " ID"}
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder="Username"
                        maxLength={150}
                        value={item?.handle ?? ""}
                        aria-invalid={!!bad}
                        onChange={(e) => setHandle(site, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void refresh();
                          }
                        }}
                      />
                      {bad && <span className="text-xs text-destructive">Check this ID.</span>}
                      {unavailable.includes(site) && (
                        <span className="text-xs text-muted-foreground">
                          {item?.value != null
                            ? "Could not refresh. Previous stats retained."
                            : "Stats unavailable. Only the link will be saved."}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
              <Button
                type="button"
                className="w-full"
                variant="outline"
                disabled={!card.links.length || !!invalid.length}
                onClick={() => void refresh()}
              >
                <ChartNoAxesCombined />
                {fetching
                  ? "Fetching stats..."
                  : changed.length || !card.links.length
                    ? "Fetch stats"
                    : "Refresh stats"}
              </Button>
              {fetching && <p role="status">Looking up public profiles...</p>}
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">Card style</h3>
              <div className="flex flex-wrap items-center gap-3">
                {Object.entries(palettes).map(([key, [base, end, accent]]) => (
                  <button
                    key={key}
                    aria-pressed={draft.palette === key}
                    aria-label={key}
                    title={key}
                    className="grid size-9 place-items-center rounded-full text-white aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-card"
                    style={{
                      background: "linear-gradient(140deg," + base + "," + end + "," + accent + ")",
                    }}
                    onClick={() => change({ palette: key as Card["palette"] })}
                  >
                    {draft.palette === key && <Check size={16} />}
                  </button>
                ))}
                <span className="text-xs text-muted-foreground">{draft.palette}</span>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border bg-surface-muted/50 p-3">
              {draft.photo ? (
                <img
                  alt="Card photo preview"
                  src={draft.photo}
                  className="size-14 shrink-0 rounded-full object-cover ring-2 ring-primary/30 sm:size-16"
                />
              ) : (
                <div className="grid size-14 shrink-0 place-items-center rounded-full border border-dashed border-primary/40 bg-primary-soft text-primary sm:size-16">
                  <Camera aria-hidden="true" className="size-6" />
                </div>
              )}
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  <input
                    hidden
                    ref={photoInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setPhotoError("");
                      void run(async () => {
                        try {
                          change({ photo: await avatar(file) });
                        } catch {
                          setPhotoError(
                            "Could not read this photo. Choose a JPG, PNG or WebP up to 8 MB.",
                          );
                        }
                      }, "Unable to add photo.");
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-2 bg-card"
                    onClick={() => photoInput.current?.click()}
                  >
                    <Upload aria-hidden="true" />
                    {draft.photo ? "Replace photo" : "Upload photo"}
                  </Button>
                  {draft.photo && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-9 text-muted-foreground hover:text-destructive"
                      title="Remove photo"
                      aria-label="Remove photo"
                      onClick={() => {
                        change({ photo: "" });
                        setPhotoError("");
                      }}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
                {photoError ? (
                  <p role="alert" className="text-xs text-destructive">
                    {photoError}
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    JPG, PNG or WebP up to 8 MB
                  </p>
                )}
              </div>
            </div>
            <label className="block space-y-1">
              Card name
              <Input
                maxLength={50}
                value={draft.name}
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            <label className="block space-y-1">
              Tagline
              <Input
                maxLength={100}
                placeholder="What are you learning?"
                value={draft.tagline}
                onChange={(e) => change({ tagline: e.target.value })}
              />
            </label>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Publishing shares both sides with anyone who has the link. Notes, email and individual
              solves stay private.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={invalid.length > 0} onClick={() => save(true)}>
                {saved?.published ? "Update public card" : "Publish card"}
              </Button>
              {!saved?.published && (
                <Button disabled={invalid.length > 0} variant="outline" onClick={() => save(false)}>
                  Save privately
                </Button>
              )}
              <Button variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </fieldset>
          <p role="status" className="text-sm">
            {busy ? "Working…" : feedback}
          </p>
        </div>
      </div>
    </>
  );
}
