import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CUSTOM_BACKGROUND_SYNC_KEY,
  deleteCustomBackground,
  loadCustomBackground,
  saveCustomBackground,
} from "./custom-background";

const STORAGE_KEY_MODE = "dsa-sheet-theme";
const STORAGE_KEY_PRESET = "dsa-studio-theme-preset";
const STORAGE_KEY_ARTWORK = "dsa-studio-theme-artwork";
const STORAGE_KEY_AMBIENT_GLOW = "dsa-studio-theme-ambient-glow";

export type ThemeMode = "light" | "dark";
export type Theme = ThemeMode; // backward compatibility
export type ThemePresetId =
  "cozy-room" | "greenhouse-studio" | "mountain-observatory" | "christmas" | "clean-slate";

export interface ThemePreset {
  id: ThemePresetId;
  name: string;
  tagline: string;
  description: string;
  hasArtwork: boolean;
  accentColor: {
    light: string;
    dark: string;
  };
  background?: {
    light: string;
    dark: string;
  };
  thumb?: {
    light: string;
    dark: string;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "clean-slate",
    name: "Clean Slate",
    tagline: "Ink & Leaf",
    description:
      "Quiet work surfaces with evergreen controls and distinct colors for progress and goals.",
    hasArtwork: false,
    accentColor: {
      light: "#254941",
      dark: "#B5D9B0",
    },
  },
  {
    id: "cozy-room",
    name: "Copper Canyon",
    tagline: "Sandstone & Sea Glass",
    description: "Sculpted apricot sandstone paired with a cool, sea-glass teal accent.",
    hasArtwork: true,
    accentColor: {
      light: "#176B62",
      dark: "#78D8C0",
    },
    background: {
      light: "/themes/cozy-room/day.webp",
      dark: "/themes/cozy-room/night.webp",
    },
    thumb: {
      light: "/themes/cozy-room/thumb-day.webp",
      dark: "/themes/cozy-room/thumb-night.webp",
    },
  },
  {
    id: "greenhouse-studio",
    name: "Cedar Vale",
    tagline: "Forest & Still Water",
    description: "A misty cedar valley reflected in still water, from sunrise to moonlight.",
    hasArtwork: true,
    accentColor: {
      light: "#059669",
      dark: "#34D399",
    },
    background: {
      light: "/themes/greenhouse-studio/day.webp",
      dark: "/themes/greenhouse-studio/night.webp",
    },
    thumb: {
      light: "/themes/greenhouse-studio/thumb-day.webp",
      dark: "/themes/greenhouse-studio/thumb-night.webp",
    },
  },
  {
    id: "mountain-observatory",
    name: "Blue Hour City",
    tagline: "Blue Glass & Apricot Light",
    description: "Cobalt glass and quiet rail platforms at sunrise and after dark.",
    hasArtwork: true,
    accentColor: {
      light: "#2563EB",
      dark: "#81B6EC",
    },
    background: {
      light: "/themes/mountain-observatory/day.webp",
      dark: "/themes/mountain-observatory/night.webp",
    },
    thumb: {
      light: "/themes/mountain-observatory/thumb-day.webp",
      dark: "/themes/mountain-observatory/thumb-night.webp",
    },
  },
  {
    id: "christmas",
    name: "Christmas",
    tagline: "A Little Winter Magic",
    description:
      "Escape into a magical Christmas wonderland, with glowing festive lights and beautiful snowy scenery.",
    hasArtwork: true,
    accentColor: {
      light: "#47765C",
      dark: "#D5B36A",
    },
    background: {
      light: "/themes/christmas/day.webp",
      dark: "/themes/christmas/night.webp",
    },
    thumb: {
      light: "/themes/christmas/thumb-day.webp",
      dark: "/themes/christmas/thumb-night.webp",
    },
  },
];

export interface CustomBackgroundInput {
  blob: Blob;
  name: string;
  width: number;
  height: number;
}

interface ThemeContextType {
  theme: ThemeMode;
  mode: ThemeMode;
  preset: ThemePresetId;
  isArtworkEnabled: boolean;
  isAmbientGlowEnabled: boolean;
  isPreferenceRestored: boolean;
  customBackgroundUrl: string | null;
  hasCustomBackground: boolean;
  setTheme: (m: ThemeMode) => void;
  setMode: (m: ThemeMode) => void;
  toggle: () => void;
  setPreset: (p: ThemePresetId) => void;
  cyclePreset: () => void;
  setIsArtworkEnabled: (enabled: boolean) => void;
  setIsAmbientGlowEnabled: (enabled: boolean) => void;
  setCustomBackground: (bg: CustomBackgroundInput) => Promise<void>;
  removeCustomBackground: () => Promise<void>;
}

const DEFAULT_THEME_PRESET: ThemePresetId = "clean-slate";

export function getThemePreset(presetId: ThemePresetId): ThemePreset {
  return (
    THEME_PRESETS.find((p) => p.id === presetId) ??
    THEME_PRESETS.find((p) => p.id === DEFAULT_THEME_PRESET) ??
    THEME_PRESETS[0]
  );
}

const ThemeContext = createContext<ThemeContextType | null>(null);

function apply(
  mode: ThemeMode,
  presetId: ThemePresetId,
  isArtworkEnabled: boolean,
  hasCustomBackground: boolean,
  isAmbientGlowEnabled: boolean,
) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.setAttribute("data-theme", presetId);

  const preset = getThemePreset(presetId);
  const activeArtwork = (preset.hasArtwork || hasCustomBackground) && isArtworkEnabled;
  root.setAttribute("data-theme-artwork", activeArtwork ? "true" : "false");
  root.setAttribute("data-theme-ambient", isAmbientGlowEnabled ? "true" : "false");
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("light");
  const [preset, setPresetState] = useState<ThemePresetId>(DEFAULT_THEME_PRESET);
  const [isArtworkEnabled, setIsArtworkEnabledState] = useState<boolean>(true);
  const [isAmbientGlowEnabled, setIsAmbientGlowEnabledState] = useState<boolean>(false);
  const [isPreferenceRestored, setIsPreferenceRestored] = useState<boolean>(false);
  const [customBackgroundUrl, setCustomBackgroundUrl] = useState<string | null>(null);
  const customUrlRef = useRef<string | null>(null);
  const bgVersionRef = useRef(0);
  const artworkToggleVersionRef = useRef(0);
  const mountedRef = useRef(true);

  const replaceCustomUrl = useCallback((nextUrl: string | null) => {
    const previous = customUrlRef.current;
    customUrlRef.current = nextUrl;
    setCustomBackgroundUrl(nextUrl);
    if (previous && previous !== nextUrl) {
      URL.revokeObjectURL(previous);
    }
  }, []);

  useEffect(() => {
    try {
      const storedMode = localStorage.getItem(STORAGE_KEY_MODE) as ThemeMode | null;
      const prefersDark =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: dark)").matches;
      const initialMode: ThemeMode = storedMode ?? (prefersDark ? "dark" : "light");

      const storedPreset = localStorage.getItem(STORAGE_KEY_PRESET) as ThemePresetId | null;
      const initialPreset: ThemePresetId =
        storedPreset && THEME_PRESETS.some((p) => p.id === storedPreset)
          ? storedPreset
          : DEFAULT_THEME_PRESET;

      const storedArtwork = localStorage.getItem(STORAGE_KEY_ARTWORK);
      const initialArtwork = storedArtwork !== null ? storedArtwork === "true" : true;

      const storedAmbientGlow = localStorage.getItem(STORAGE_KEY_AMBIENT_GLOW);
      const initialAmbientGlow = storedAmbientGlow === "true";

      setModeState(initialMode);
      setPresetState(initialPreset);
      setIsArtworkEnabledState(initialArtwork);
      setIsAmbientGlowEnabledState(initialAmbientGlow);
      setIsPreferenceRestored(true);
      apply(
        initialMode,
        initialPreset,
        initialArtwork,
        Boolean(customUrlRef.current),
        initialAmbientGlow,
      );
    } catch {
      setIsPreferenceRestored(true);
      apply("light", DEFAULT_THEME_PRESET, true, Boolean(customUrlRef.current), false);
    }
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (!isPreferenceRestored) return;
    apply(mode, preset, isArtworkEnabled, Boolean(customBackgroundUrl), isAmbientGlowEnabled);
  }, [
    mode,
    preset,
    isArtworkEnabled,
    isAmbientGlowEnabled,
    customBackgroundUrl,
    isPreferenceRestored,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    async function syncStoredBackground() {
      const version = ++bgVersionRef.current;
      let stored;
      try {
        stored = await loadCustomBackground();
      } catch {
        return;
      }
      if (cancelled || !mountedRef.current || version !== bgVersionRef.current) return;
      if (stored) {
        const nextUrl = URL.createObjectURL(stored.blob);
        replaceCustomUrl(nextUrl);
      } else {
        replaceCustomUrl(null);
      }
    }

    void syncStoredBackground();

    function onStorage(event: StorageEvent) {
      if (event.key === CUSTOM_BACKGROUND_SYNC_KEY) {
        void syncStoredBackground();
      } else if (event.key === STORAGE_KEY_ARTWORK) {
        artworkToggleVersionRef.current += 1;
        setIsArtworkEnabledState(event.newValue !== "false");
      } else if (event.key === STORAGE_KEY_AMBIENT_GLOW) {
        setIsAmbientGlowEnabledState(event.newValue === "true");
      } else if (event.key === null) {
        setIsAmbientGlowEnabledState(false);
      }
    }

    window.addEventListener("storage", onStorage);
    return () => {
      mountedRef.current = false;
      cancelled = true;
      window.removeEventListener("storage", onStorage);
      if (customUrlRef.current) {
        URL.revokeObjectURL(customUrlRef.current);
        customUrlRef.current = null;
      }
    };
  }, [replaceCustomUrl]);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    try {
      localStorage.setItem(STORAGE_KEY_MODE, m);
    } catch {
      // ignore
    }
  }, []);

  const setPreset = useCallback((p: ThemePresetId) => {
    setPresetState(p);
    try {
      localStorage.setItem(STORAGE_KEY_PRESET, p);
    } catch {
      // ignore
    }
  }, []);

  const setIsArtworkEnabled = useCallback((enabled: boolean) => {
    artworkToggleVersionRef.current += 1;
    setIsArtworkEnabledState(enabled);
    try {
      localStorage.setItem(STORAGE_KEY_ARTWORK, String(enabled));
    } catch {
      // ignore
    }
  }, []);

  const setIsAmbientGlowEnabled = useCallback((enabled: boolean) => {
    setIsAmbientGlowEnabledState(enabled);
    try {
      localStorage.setItem(STORAGE_KEY_AMBIENT_GLOW, String(enabled));
    } catch {
      // ignore
    }
  }, []);

  const toggle = useCallback(() => {
    setMode(mode === "dark" ? "light" : "dark");
  }, [mode, setMode]);

  const cyclePreset = useCallback(() => {
    const currentIndex = THEME_PRESETS.findIndex((p) => p.id === preset);
    const nextIndex = (currentIndex + 1) % THEME_PRESETS.length;
    setPreset(THEME_PRESETS[nextIndex].id);
  }, [preset, setPreset]);

  const setCustomBackground = useCallback(
    async (bg: CustomBackgroundInput) => {
      const toggleVersion = artworkToggleVersionRef.current;
      await saveCustomBackground({ ...bg, updatedAt: Date.now() });
      bgVersionRef.current += 1;
      const shouldActivateArtwork = toggleVersion === artworkToggleVersionRef.current;
      if (shouldActivateArtwork) {
        try {
          localStorage.setItem(STORAGE_KEY_ARTWORK, "true");
        } catch {
          // ignore
        }
      }
      if (!mountedRef.current) return;
      const nextUrl = URL.createObjectURL(bg.blob);
      replaceCustomUrl(nextUrl);
      if (shouldActivateArtwork) {
        setIsArtworkEnabledState(true);
      }
    },
    [replaceCustomUrl],
  );

  const removeCustomBackground = useCallback(async () => {
    await deleteCustomBackground();
    bgVersionRef.current += 1;
    if (!mountedRef.current) return;
    replaceCustomUrl(null);
  }, [replaceCustomUrl]);

  const value = useMemo(
    () => ({
      theme: mode,
      mode,
      preset,
      isArtworkEnabled,
      isAmbientGlowEnabled,
      isPreferenceRestored,
      customBackgroundUrl,
      hasCustomBackground: Boolean(customBackgroundUrl),
      setTheme: setMode,
      setMode,
      toggle,
      setPreset,
      cyclePreset,
      setIsArtworkEnabled,
      setIsAmbientGlowEnabled,
      setCustomBackground,
      removeCustomBackground,
    }),
    [
      mode,
      preset,
      isArtworkEnabled,
      isAmbientGlowEnabled,
      isPreferenceRestored,
      customBackgroundUrl,
      setMode,
      toggle,
      setPreset,
      cyclePreset,
      setIsArtworkEnabled,
      setIsAmbientGlowEnabled,
      setCustomBackground,
      removeCustomBackground,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    return {
      theme: "light" as ThemeMode,
      mode: "light" as ThemeMode,
      preset: DEFAULT_THEME_PRESET,
      isArtworkEnabled: true,
      isAmbientGlowEnabled: false,
      isPreferenceRestored: false,
      customBackgroundUrl: null as string | null,
      hasCustomBackground: false,
      setTheme: () => {},
      setMode: () => {},
      toggle: () => {},
      setPreset: () => {},
      cyclePreset: () => {},
      setIsArtworkEnabled: () => {},
      setIsAmbientGlowEnabled: () => {},
      setCustomBackground: async () => {},
      removeCustomBackground: async () => {},
    };
  }
  return context;
}
