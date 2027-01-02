import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Check, Moon, Palette, Sun, Upload } from "lucide-react";
import { useTheme, THEME_PRESETS, getThemePreset } from "@/lib/theme";
import {
  CUSTOM_BACKGROUND_ACCEPT,
  prepareCustomBackground,
  type ProcessedCustomBackground,
} from "@/lib/custom-background";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

export function ThemeSelector() {
  const {
    mode,
    preset,
    isArtworkEnabled,
    isAmbientGlowEnabled,
    isPreferenceRestored,
    customBackgroundUrl,
    hasCustomBackground,
    toggle,
    setMode,
    setPreset,
    cyclePreset,
    setIsArtworkEnabled,
    setIsAmbientGlowEnabled,
    setCustomBackground,
    removeCustomBackground,
  } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<ProcessedCustomBackground | null>(null);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bgError, setBgError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftUrlRef = useRef<string | null>(null);
  const prepareRequestRef = useRef(0);

  const isDark = mode === "dark";
  const currentPreset = getThemePreset(preset);

  function clearDraft() {
    prepareRequestRef.current += 1;
    if (draftUrlRef.current) {
      URL.revokeObjectURL(draftUrlRef.current);
      draftUrlRef.current = null;
    }
    setDraft(null);
    setProcessing(false);
  }

  useEffect(() => {
    return () => {
      prepareRequestRef.current += 1;
      if (draftUrlRef.current) {
        URL.revokeObjectURL(draftUrlRef.current);
        draftUrlRef.current = null;
      }
    };
  }, []);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || saving) return;

    const requestId = ++prepareRequestRef.current;
    setBgError("");
    setProcessing(true);
    try {
      const processed = await prepareCustomBackground(file);
      if (requestId !== prepareRequestRef.current) {
        URL.revokeObjectURL(processed.previewUrl);
        return;
      }
      if (draftUrlRef.current) {
        URL.revokeObjectURL(draftUrlRef.current);
      }
      draftUrlRef.current = processed.previewUrl;
      setDraft(processed);
    } catch (error) {
      if (requestId !== prepareRequestRef.current) return;
      setBgError(
        error instanceof Error
          ? error.message
          : "Could not read this image. Try another PNG, JPEG, or WebP file.",
      );
    } finally {
      if (requestId === prepareRequestRef.current) {
        setProcessing(false);
      }
    }
  }

  async function applyDraft() {
    if (!draft || saving) return;
    setBgError("");
    setSaving(true);
    try {
      await setCustomBackground({
        blob: draft.blob,
        name: draft.name,
        width: draft.width,
        height: draft.height,
      });
      clearDraft();
    } catch (error) {
      setBgError(
        error instanceof Error
          ? error.message
          : "Could not save this image on this device. Free up browser storage and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    if (saving) return;
    setBgError("");
    setSaving(true);
    try {
      await removeCustomBackground();
      clearDraft();
    } catch (error) {
      setBgError(
        error instanceof Error
          ? error.message
          : "Could not remove the saved background. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  // Global keyboard shortcut: Press "T" outside input to cycle theme atmospheres
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable
      ) {
        return;
      }
      if ((e.key === "t" || e.key === "T") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        cyclePreset();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cyclePreset]);

  return (
    <div className="flex items-center gap-1 sm:gap-2">
      {/* Quick Day / Night Toggle Button */}
      <Button
        variant="ghost"
        size="icon"
        onClick={toggle}
        className="h-[var(--ctrl-sm)] w-[var(--ctrl-sm)] sm:h-[var(--ctrl-md)] sm:w-[var(--ctrl-md)] text-muted-foreground hover:text-foreground cursor-pointer"
        aria-label={isDark ? "Switch to day mode" : "Switch to night mode"}
        title={isDark ? "Switch to day mode" : "Switch to night mode"}
      >
        {/* The saved mode is only known in the browser. Until it is restored,
            keep the slot empty so a dark-mode user never sees the moon flash (#17). */}
        {!isPreferenceRestored ? (
          <span aria-hidden="true" className="inline-block h-[var(--icon-sm)] w-[var(--icon-sm)]" />
        ) : isDark ? (
          <Sun className="h-[var(--icon-sm)] w-[var(--icon-sm)]" />
        ) : (
          <Moon className="h-[var(--icon-sm)] w-[var(--icon-sm)]" />
        )}
      </Button>

      {/* Theme Library Popover Trigger */}
      <Popover
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) {
            clearDraft();
            setBgError("");
          }
        }}
      >
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-[var(--ctrl-sm)] sm:h-[var(--ctrl-md)] px-1.5 sm:gap-1.5 sm:px-3 text-fluid-xs text-muted-foreground hover:text-foreground cursor-pointer"
            aria-label="Open theme library"
            title={`Atmosphere: ${currentPreset.name} (Press T to cycle)`}
          >
            <Palette className="h-[var(--icon-sm)] w-[var(--icon-sm)] text-primary shrink-0" />
            <span className="hidden sm:inline-flex items-center gap-1.5 font-medium text-foreground">
              {currentPreset.name}
              <span
                className="h-[clamp(0.5rem,0.55vw,0.65rem)] w-[clamp(0.5rem,0.55vw,0.65rem)] rounded-full shrink-0 shadow-xs"
                style={{
                  backgroundColor: isDark
                    ? currentPreset.accentColor.dark
                    : currentPreset.accentColor.light,
                }}
              />
            </span>
          </Button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-labelledby="theme-library-title"
          className="theme-library max-h-[min(36rem,var(--radix-popover-content-available-height))] w-[calc(100vw-24px)] max-w-[25rem] overflow-y-auto overscroll-contain rounded-2xl p-0"
        >
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b bg-popover px-4 py-3">
            <h3 id="theme-library-title" className="text-sm font-semibold tracking-tight">
              Theme Library
            </h3>
            <div role="group" aria-label="Color mode" className="flex rounded-lg bg-muted p-0.5">
              {(
                [
                  ["light", "Light", Sun],
                  ["dark", "Dark", Moon],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-popover aria-pressed:text-foreground aria-pressed:shadow-xs pointer-coarse:min-h-11"
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="px-4 pt-4">
            <div className="grid grid-cols-2 gap-2.5">
              {THEME_PRESETS.map((p) => {
                const isSelected = preset === p.id;
                const thumbUrl = p.thumb ? (isDark ? p.thumb.dark : p.thumb.light) : null;

                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setPreset(p.id)}
                    className={`group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/5 ring-1 ring-primary/25"
                        : "border-border bg-card hover:border-primary/45 hover:bg-muted/35"
                    }`}
                  >
                    {/* Thumbnail preview */}
                    <div className="relative aspect-[2/1] w-full overflow-hidden border-b border-border/60 bg-muted">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt=""
                          decoding="async"
                          className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
                        />
                      ) : (
                        <div className="clean-slate-preview grid h-full w-full place-items-center">
                          <div className="clean-slate-preview-window" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </div>
                        </div>
                      )}

                      {/* Accent color dot indicator */}
                      {isSelected && (
                        <div className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check aria-hidden="true" className="size-3" />
                        </div>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="w-full px-2.5 py-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <span
                          aria-hidden="true"
                          className="size-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: isDark ? p.accentColor.dark : p.accentColor.light,
                          }}
                        />
                        <span className="truncate">{p.name}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {p.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Artwork Toggle (if current preset or custom background supports artwork) */}
          {(preset !== "clean-slate" || hasCustomBackground) && (
            <div className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-xl border bg-muted/35 px-3 py-2.5">
              <div className="space-y-0.5">
                <Label htmlFor="artwork-toggle" className="text-xs font-medium cursor-pointer">
                  Background Artwork
                </Label>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {hasCustomBackground && preset === "clean-slate"
                    ? "Show or hide your custom background without reselecting it."
                    : currentPreset.description}
                </p>
              </div>
              <Switch
                id="artwork-toggle"
                checked={isArtworkEnabled}
                onCheckedChange={setIsArtworkEnabled}
              />
            </div>
          )}

          {/* Optional Ambient Glow Effect Toggle */}
          <div
            className={`mx-4 ${
              preset !== "clean-slate" || hasCustomBackground ? "mt-2.5" : "mt-4"
            } flex items-center justify-between gap-3 rounded-xl border bg-muted/35 px-3 py-2.5`}
          >
            <div className="space-y-0.5">
              <Label htmlFor="ambient-glow-toggle" className="text-xs font-medium cursor-pointer">
                Ambient Glow
              </Label>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Subtle theme-tinted light along the edges. Static with reduced motion.
              </p>
            </div>
            <Switch
              id="ambient-glow-toggle"
              checked={isAmbientGlowEnabled}
              onCheckedChange={setIsAmbientGlowEnabled}
            />
          </div>

          <div className="mx-4 mt-3 space-y-2.5 border-t py-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-foreground">Custom background</p>
                <p className="text-[11px] text-muted-foreground">Stays on this device.</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={CUSTOM_BACKGROUND_ACCEPT}
                disabled={processing || saving}
                aria-label="Choose custom background image"
                className="sr-only"
                onChange={(event) => void handleFileChange(event)}
              />
              {!draft && !hasCustomBackground && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={processing || saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-7 px-2.5 text-xs"
                >
                  <Upload aria-hidden="true" className="size-3.5" /> Choose image
                </Button>
              )}
            </div>

            {processing && (
              <p role="status" className="text-xs text-muted-foreground">
                Processing image…
              </p>
            )}

            {draft ? (
              <div className="space-y-2 rounded-lg border border-border/70 bg-muted/30 p-2">
                <img
                  src={draft.previewUrl}
                  alt="Custom background preview"
                  className="h-16 w-full rounded border border-border object-cover"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[11px] text-muted-foreground">
                    {draft.name}
                  </span>
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={saving}
                      onClick={clearDraft}
                      className="h-7 px-2 text-xs"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={saving}
                      onClick={() => void applyDraft()}
                      className="h-7 px-2.5 text-xs"
                    >
                      {saving ? "Saving…" : "Apply"}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              hasCustomBackground &&
              customBackgroundUrl && (
                <div className="space-y-2 rounded-lg border border-border/70 bg-muted/30 p-2">
                  <img
                    src={customBackgroundUrl}
                    alt="Current custom background"
                    className="h-16 w-full rounded border border-border object-cover"
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={processing || saving}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-7 px-2.5 text-xs"
                    >
                      Replace
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={processing || saving}
                      onClick={() => void handleRemove()}
                      className="h-7 px-2.5 text-xs text-destructive hover:text-destructive"
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              )
            )}

            {bgError && (
              <p role="alert" className="text-xs text-destructive">
                {bgError}
              </p>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
