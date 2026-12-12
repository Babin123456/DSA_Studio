import { useRef, useState } from "react";
import {
  ArrowUpRight,
  Copy,
  Rotate3D,
  Share2,
  Star,
  ShieldCheck,
  ChessKnight,
  Github,
  Download,
  Linkedin,
  MessageCircle,
} from "lucide-react";
import { StudioLogo } from "@/components/StudioLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { palettes, platforms, type Card } from "@/lib/studio-card";

export function ShareCard({ slug }: { slug: string }) {
  const [message, setMessage] = useState("");
  const url = new URL("/profile/" + slug, window.location.origin).href;
  const encoded = encodeURIComponent(url);
  const title = "DSA Studio coding profile";
  const services = [
    {
      name: "LinkedIn",
      icon: <Linkedin />,
      href: "https://www.linkedin.com/sharing/share-offsite/?url=" + encoded,
    },
    {
      name: "X",
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
          <path d="M3 3h5.8L21 21h-5.8z" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m3 21 7.8-9M13.4 11 21 3" stroke="currentColor" strokeWidth="2" />
        </svg>
      ),
      href:
        "https://twitter.com/intent/tweet?text=" + encodeURIComponent(title) + "&url=" + encoded,
    },
    {
      name: "WhatsApp",
      icon: <MessageCircle />,
      href: "https://wa.me/?text=" + encodeURIComponent(title + " " + url),
    },
  ];
  async function share(native: boolean) {
    setMessage("");
    try {
      if (native) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setMessage("Link copied");
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError"))
        setMessage("Select the link to copy it.");
    }
  }
  return (
    <section aria-label="Share public profile" className="space-y-3 rounded-xl border bg-card p-3">
      <h3 className="text-sm font-semibold">Share profile</h3>
      <div className="flex flex-wrap gap-2">
        {services.map(({ name, icon, href }) => (
          <Button key={name} asChild size="sm" variant="outline" className="grow gap-1.5 px-2">
            <a href={href} target="_blank" rel="noopener noreferrer">
              {icon}
              {name}
            </a>
          </Button>
        ))}
        {typeof navigator.share === "function" && (
          <Button variant="outline" size="sm" onClick={() => void share(true)}>
            <Share2 />
            More
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Input
          readOnly
          value={url}
          aria-label="Public profile link"
          className="min-w-0 flex-1 text-xs"
          onFocus={(e) => e.target.select()}
        />
        <Button variant="secondary" size="sm" onClick={() => void share(false)}>
          <Copy />
          Copy link
        </Button>
      </div>
      {message && (
        <p role="status" className="text-xs">
          {message}
        </p>
      )}
    </section>
  );
}
export function ProfileCard({ card, date }: { card: Card; date?: string }) {
  const [back, flip] = useState(false);
  const face = useRef<HTMLElement>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    const node = face.current;
    if (!node || exporting) return;
    setExporting(true);
    setError("");
    try {
      const { toPng } = await import("html-to-image");
      await Promise.all(Array.from(node.querySelectorAll("img"), (img) => img.decode()));
      const png = await toPng(node, {
        pixelRatio: Math.min(4, 1280 / node.offsetWidth),
        skipFonts: true,
        style: {
          transform: "none",
          height: node.offsetHeight + "px",
          boxShadow: "none",
          backfaceVisibility: "visible",
        },
      });
      const a = document.createElement("a");
      a.download = back ? "dsa-studio-progress.png" : "dsa-studio-profile.png";
      a.href = png;
      a.click();
    } catch {
      setError("Could not save the card image. Please try again.");
    } finally {
      setExporting(false);
    }
  }
  const [base, end, accent] = palettes[card.palette];
  const { stats } = card;
  const percent = stats.total ? Math.min(100, (100 * stats.solved) / stats.total) : 0;
  const valid = card.links.filter((link) => link.handle);
  return (
    <div className="mx-auto w-full max-w-xl min-w-0 space-y-3">
      <div style={{ perspective: 1200 }}>
        <div
          className="grid transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{ transformStyle: "preserve-3d", transform: back ? "rotateY(180deg)" : "none" }}
        >
          {[false, true].map((reverse) => (
            <article
              key={String(reverse)}
              ref={reverse === back ? face : undefined}
              inert={reverse !== back}
              aria-label={reverse ? "Studio progress" : "Coding profiles"}
              className="relative isolate col-start-1 row-start-1 flex min-h-80 min-w-0 flex-col overflow-hidden rounded-3xl border border-white/20 p-5 text-white shadow-xl sm:p-7"
              style={{
                backfaceVisibility: "hidden",
                transform: reverse ? "rotateY(180deg)" : "rotateY(0deg)",
                background:
                  "radial-gradient(ellipse at 90% -20%," +
                  accent +
                  "45, transparent 59%),radial-gradient(ellipse at -20% 100%," +
                  accent +
                  "23, transparent 49%),linear-gradient(142deg," +
                  end +
                  ", " +
                  base +
                  " 67%, " +
                  base +
                  ")",
              }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
              >
                <div
                  className="absolute inset-0 opacity-20"
                  style={{
                    backgroundImage: "radial-gradient(" + accent + " 0.7px, transparent 0.9px)",
                    backgroundSize: "15px 15px",
                    maskImage:
                      "linear-gradient(140deg,black,transparent 44%,transparent 67%,black)",
                  }}
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(117deg,transparent 20%," +
                      accent +
                      "07 20%,transparent 47%,transparent 74%," +
                      accent +
                      "0a 74%,transparent)",
                  }}
                />
                <StudioLogo className="absolute top-1/2 left-1/2 h-[95%] w-[78%] -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.38] brightness-150 saturate-125 mix-blend-screen" />
              </div>
              <button
                type="button"
                aria-label={reverse ? "Flip card to profiles" : "Flip card to progress"}
                disabled={exporting}
                onClick={() => flip((current) => !current)}
                className="absolute inset-0 z-10 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
              />
              <header className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className="flex items-center gap-2 text-sm tracking-tight">
                  <StudioLogo className="size-8 rounded-xl bg-white" />
                  DSA Studio
                </span>
                <span className="rounded-full border border-white/20 bg-black/25 px-3 py-1 font-mono text-[10px] tracking-widest">
                  {reverse ? "PROGRESS" : "PROFILE"}
                </span>
              </header>
              {reverse ? (
                <div className="my-auto space-y-5 py-6">
                  <div>
                    <div className="mb-6 flex items-center gap-3">
                      {card.photo && (
                        <img
                          className="size-12 rounded-full object-cover ring-2 ring-white/30"
                          src={card.photo}
                          alt=""
                        />
                      )}
                      <h2 className="text-xl font-bold [overflow-wrap:anywhere]">{card.name}</h2>
                    </div>
                    <p className="text-sm text-white/80"> Roadmap progress</p>
                    <p className="my-2 text-sm">
                      <strong className="text-4xl tracking-tight" style={{ color: accent }}>
                        {stats.solved}
                      </strong>{" "}
                      / {stats.total} solved
                    </p>
                    <div className="h-2 overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full"
                        style={{ background: accent, width: percent + "%" }}
                      />
                    </div>
                  </div>
                  <dl className="grid grid-cols-3 gap-2">
                    {[
                      ["Day streak", stats.currentStreak],
                      ["Best streak", stats.longestStreak],
                      ["Active days", stats.activeDays],
                    ].map(([label, n]) => (
                      <div
                        key={label}
                        className="flex flex-col-reverse justify-end rounded-xl bg-black/20 p-2 sm:p-4"
                      >
                        <dt className="text-xs text-white/80">{label}</dt>
                        <dd className="text-2xl font-semibold">{n}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-4 py-6">
                    {card.photo ? (
                      <img
                        className="size-16 shrink-0 rounded-full border-2 border-white/80 object-cover shadow-lg sm:size-20"
                        alt=""
                        src={card.photo}
                      />
                    ) : (
                      <span
                        className="grid size-16 shrink-0 place-items-center rounded-full border border-white/30 bg-white/10 text-2xl font-bold"
                        style={{ color: accent }}
                      >
                        {Array.from(card.name)[0]?.toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{card.name}</h2>
                      <p className="mt-1 text-sm text-white/80">{card.tagline}</p>
                    </div>
                  </div>
                  <div className="mb-5 divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/15 bg-black/20">
                    {valid.map(
                      ({ site, handle, value, stars, followers, peak, badge, difficulty }) => {
                        const ranked = site === "LeetCode" && badge;
                        return (
                          <div
                            key={site}
                            className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-xs sm:px-4"
                          >
                            <div
                              className={
                                ranked
                                  ? "grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1"
                                  : "contents"
                              }
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1 font-semibold">
                                  {site === "GitHub" && <Github size={14} />}
                                  {site}
                                </div>
                                <div className="truncate text-white/75">@{handle}</div>
                              </div>
                              {ranked && (
                                <span
                                  className="flex flex-col items-center gap-0.5 text-[10px] font-semibold leading-tight"
                                  style={{ color: accent }}
                                >
                                  <span className="grid size-8 place-items-center rounded-full border border-current/30 bg-white/10">
                                    {badge === "Knight" ? (
                                      <ChessKnight aria-hidden="true" size={20} />
                                    ) : (
                                      <ShieldCheck aria-hidden="true" size={20} />
                                    )}
                                  </span>
                                  {badge}
                                </span>
                              )}
                              <div
                                className={
                                  ranked
                                    ? "flex min-w-0 items-center justify-end gap-1"
                                    : "contents"
                                }
                              >
                                <span
                                  className={
                                    "flex flex-wrap items-center justify-end gap-1 text-right font-medium tabular-nums " +
                                    (ranked ? "min-w-0" : "max-w-[56%]")
                                  }
                                  style={{ color: accent }}
                                >
                                  {value !== null && value + " " + platforms[site][1]}
                                  {site === "GitHub" && stars !== null && (
                                    <>
                                      <Star size={13} aria-label="stars" />
                                      {stars}
                                    </>
                                  )}
                                  {followers !== undefined && (
                                    <span className="w-full text-[11px] text-white/80">
                                      {followers} followers
                                    </span>
                                  )}
                                  {peak !== undefined && (
                                    <span className="w-full text-[11px] text-white/80">
                                      {site === "LeetCode" ? "Peak rating" : "Peak"} {peak}
                                    </span>
                                  )}
                                </span>
                                <a
                                  aria-label={"Open " + site + " profile for " + handle}
                                  className={
                                    "relative z-20 -my-1 grid shrink-0 place-items-center rounded-full bg-white/5 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white " +
                                    (ranked ? "size-7 sm:size-9" : "size-9")
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  href={platforms[site][0] + handle}
                                >
                                  <ArrowUpRight size={16} />
                                </a>
                              </div>
                            </div>
                            {difficulty && (
                              <div className="w-full space-y-1">
                                <div
                                  aria-hidden="true"
                                  className="flex h-1.5 overflow-hidden rounded-full bg-white/10"
                                >
                                  {[difficulty.easy, difficulty.medium, difficulty.hard].map(
                                    (n, i) => (
                                      <span
                                        key={i}
                                        style={{
                                          width: (100 * n) / Math.max(1, value ?? 0) + "%",
                                          background: ["#6ee7b7", "#fcd34d", "#fda4af"][i],
                                        }}
                                      />
                                    ),
                                  )}
                                </div>
                                <div className="flex flex-wrap justify-between gap-1 text-[11px]">
                                  <span>Easy {difficulty.easy}</span>
                                  <span>Medium {difficulty.medium}</span>
                                  <span>Hard {difficulty.hard}</span>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      },
                    )}
                    {!valid.length && (
                      <p className="p-4 text-sm text-white/80">
                        Flip to see my DSA Studio progress.
                      </p>
                    )}
                  </div>
                </>
              )}
              <footer className="mt-auto flex flex-wrap justify-between gap-1 text-[11px] text-white/75">
                <span className="flex items-center gap-1">
                  <Rotate3D size={14} />
                  {reverse ? "Practice snapshot" : "Coding profiles"}
                </span>
                <span>
                  {date
                    ? new Date(date).toLocaleDateString("en", { dateStyle: "medium" })
                    : "Preview"}
                </span>
              </footer>
            </article>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button disabled={exporting} size="sm" variant="outline" onClick={() => flip(!back)}>
          <Rotate3D />
          {back ? "Show profiles" : "Flip to Studio stats"}
        </Button>
        <Button size="sm" variant="outline" disabled={exporting} onClick={() => void download()}>
          <Download />
          {exporting ? "Saving..." : "Save PNG"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
