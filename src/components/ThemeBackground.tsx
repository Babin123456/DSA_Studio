import { useTheme, getThemePreset } from "@/lib/theme";

export function ThemeBackground() {
  const { mode, preset, isArtworkEnabled, isPreferenceRestored, customBackgroundUrl } = useTheme();
  const artworkSrc =
    isPreferenceRestored && isArtworkEnabled
      ? (customBackgroundUrl ?? getThemePreset(preset).background?.[mode])
      : undefined;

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
    </div>
  );
}
