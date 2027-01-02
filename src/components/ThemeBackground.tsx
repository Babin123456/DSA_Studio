import { useTheme, getThemePreset } from "@/lib/theme";

export function ThemeBackground() {
  const {
    mode,
    preset,
    isArtworkEnabled,
    isAmbientGlowEnabled,
    isPreferenceRestored,
    customBackgroundUrl,
  } = useTheme();
  const artworkSrc =
    isPreferenceRestored && isArtworkEnabled
      ? (customBackgroundUrl ?? getThemePreset(preset).background?.[mode])
      : undefined;
  const showAmbientGlow = isPreferenceRestored && isAmbientGlowEnabled;

  return (
    <div
      aria-hidden="true"
      className="workspace-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[var(--canvas)] select-none"
    >
      {artworkSrc && (
        <>
          <img
            src={artworkSrc}
            alt=""
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="workspace-artwork-veil absolute inset-0" />
        </>
      )}
      {showAmbientGlow && (
        <div
          aria-hidden="true"
          data-testid="ambient-glow-layer"
          className="workspace-ambient-glow pointer-events-none absolute inset-0"
        />
      )}
    </div>
  );
}
