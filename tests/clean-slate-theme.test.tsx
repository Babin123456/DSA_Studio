import { describe, expect, it } from "vitest";
import { THEME_PRESETS } from "@/lib/theme";
import {
  CLEAN_SLATE_TOKENS,
  contrastRatio,
  isNeutralGrayHex,
} from "@/lib/theme-contrast";

describe("Clean Slate neutral palette (Issue #155)", () => {
  it("uses neutral white, black, and gray for Clean Slate accentColor", () => {
    const cleanSlate = THEME_PRESETS.find((p) => p.id === "clean-slate");
    expect(cleanSlate).toBeDefined();
    expect(cleanSlate?.hasArtwork).toBe(false);
    expect(isNeutralGrayHex(cleanSlate!.accentColor.light)).toBe(true);
    expect(isNeutralGrayHex(cleanSlate!.accentColor.dark)).toBe(true);
  });

  it("keeps all Clean Slate light and dark tokens neutral", () => {
    for (const [key, value] of Object.entries(CLEAN_SLATE_TOKENS.light)) {
      expect(isNeutralGrayHex(value), `light.${key} (${value}) should be neutral`).toBe(true);
    }
    for (const [key, value] of Object.entries(CLEAN_SLATE_TOKENS.dark)) {
      expect(isNeutralGrayHex(value), `dark.${key} (${value}) should be neutral`).toBe(true);
    }
  });

  it("meets WCAG AA contrast (>= 4.5:1) for text, muted text, and primary buttons", () => {
    expect(
      contrastRatio(CLEAN_SLATE_TOKENS.light.foreground, CLEAN_SLATE_TOKENS.light.background),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(CLEAN_SLATE_TOKENS.light.mutedForeground, CLEAN_SLATE_TOKENS.light.background),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(CLEAN_SLATE_TOKENS.light.primaryForeground, CLEAN_SLATE_TOKENS.light.primary),
    ).toBeGreaterThanOrEqual(4.5);

    expect(
      contrastRatio(CLEAN_SLATE_TOKENS.dark.foreground, CLEAN_SLATE_TOKENS.dark.background),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(CLEAN_SLATE_TOKENS.dark.mutedForeground, CLEAN_SLATE_TOKENS.dark.background),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(CLEAN_SLATE_TOKENS.dark.primaryForeground, CLEAN_SLATE_TOKENS.dark.primary),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("preserves themed artwork presets alongside Clean Slate", () => {
    const artworkPresets = THEME_PRESETS.filter((p) => p.id !== "clean-slate");
    expect(artworkPresets.length).toBeGreaterThanOrEqual(3);
    for (const preset of artworkPresets) {
      expect(preset.hasArtwork).toBe(true);
    }
  });
});
