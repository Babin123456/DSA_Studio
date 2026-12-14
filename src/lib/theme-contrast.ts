/**
 * Neutral white, black, and gray palette tokens for the Clean Slate default theme.
 * Used both as a single source of truth for theme audits and contrast verification.
 */
export const CLEAN_SLATE_TOKENS = {
  light: {
    background: "#FFFFFF",
    foreground: "#09090B",
    card: "#FFFFFF",
    cardForeground: "#09090B",
    muted: "#F4F4F5",
    mutedForeground: "#525252",
    border: "#E4E4E7",
    primary: "#18181B",
    primaryForeground: "#FAFAFA",
    ring: "#18181B",
    chartSurface: "#FAFAFA",
  },
  dark: {
    background: "#09090B",
    foreground: "#FAFAFA",
    card: "#111113",
    cardForeground: "#FAFAFA",
    muted: "#18181B",
    mutedForeground: "#A1A1A1",
    border: "#27272A",
    primary: "#FAFAFA",
    primaryForeground: "#09090B",
    ring: "#E4E4E7",
    chartSurface: "#141416",
  },
} as const;

/**
 * Parses a #RRGGBB hex color into [r, g, b] in 0..255.
 */
export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, got: ${hex}`);
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

/**
 * Returns true when a hex color is strictly neutral (R == G == B or within <= 4 channel delta).
 */
export function isNeutralGrayHex(hex: string, maxDelta = 4): boolean {
  const [r, g, b] = parseHexRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max - min <= maxDelta;
}

/**
 * Computes WCAG 2.1 relative luminance for a #RRGGBB hex color.
 */
export function relativeLuminance(hex: string): number {
  const channels = parseHexRgb(hex).map((c) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * Computes WCAG 2.1 contrast ratio between two #RRGGBB hex colors.
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
