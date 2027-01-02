import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeBackground } from "@/components/ThemeBackground";
import { ThemeSelector } from "@/components/ThemeSelector";
import { ThemeProvider } from "@/lib/theme";

vi.mock("@/lib/custom-background", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/custom-background")>();
  return {
    ...actual,
    loadCustomBackground: vi.fn(async () => null),
  };
});

const STORAGE_KEY_AMBIENT_GLOW = "dsa-studio-theme-ambient-glow";
const STORAGE_KEY_MODE = "dsa-sheet-theme";
const STORAGE_KEY_PRESET = "dsa-studio-theme-preset";
const STORAGE_KEY_ARTWORK = "dsa-studio-theme-artwork";

function renderThemeUI() {
  return render(
    <ThemeProvider>
      <ThemeBackground />
      <ThemeSelector />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-theme-artwork");
  document.documentElement.removeAttribute("data-theme-ambient");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ambient glow background effect", () => {
  it("is disabled by default (opt-in) and renders no glow layer", async () => {
    await act(async () => {
      renderThemeUI();
    });

    expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("false");
    expect(screen.queryByTestId("ambient-glow-layer")).toBeNull();
  });

  it("does not render the glow layer during SSR before preferences are restored", () => {
    localStorage.setItem(STORAGE_KEY_AMBIENT_GLOW, "true");
    const html = renderToString(
      <ThemeProvider>
        <ThemeBackground />
        <ThemeSelector />
      </ThemeProvider>,
    );

    expect(html).not.toContain("ambient-glow-layer");
  });

  it("enables, disables, and persists the preference via the accessible theme toggle", async () => {
    const view = renderThemeUI();

    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    const toggle = await screen.findByRole("switch", { name: "Ambient Glow" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(toggle.getAttribute("aria-checked")).toBe("true");
      expect(localStorage.getItem(STORAGE_KEY_AMBIENT_GLOW)).toBe("true");
      expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("true");
      expect(screen.getByTestId("ambient-glow-layer")).toBeTruthy();
    });

    // Re-mounting restores the saved opt-in preference.
    view.unmount();
    await act(async () => {
      renderThemeUI();
    });
    expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("true");
    expect(screen.getByTestId("ambient-glow-layer")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    const restoredToggle = await screen.findByRole("switch", { name: "Ambient Glow" });
    expect(restoredToggle.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(restoredToggle);
    await waitFor(() => {
      expect(localStorage.getItem(STORAGE_KEY_AMBIENT_GLOW)).toBe("false");
      expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("false");
      expect(screen.queryByTestId("ambient-glow-layer")).toBeNull();
    });
  });

  it("syncs ambient glow changes across tabs via storage events", async () => {
    await act(async () => {
      renderThemeUI();
    });

    expect(screen.queryByTestId("ambient-glow-layer")).toBeNull();

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: STORAGE_KEY_AMBIENT_GLOW,
          newValue: "true",
        }),
      );
    });
    expect(screen.getByTestId("ambient-glow-layer")).toBeTruthy();
    expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("true");

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: STORAGE_KEY_AMBIENT_GLOW,
          newValue: "false",
        }),
      );
    });
    expect(screen.queryByTestId("ambient-glow-layer")).toBeNull();
    expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("false");

    // Re-enable and verify a cross-tab localStorage.clear() (key: null) turns glow off.
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: STORAGE_KEY_AMBIENT_GLOW,
          newValue: "true",
        }),
      );
    });
    expect(screen.getByTestId("ambient-glow-layer")).toBeTruthy();

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: null,
        }),
      );
    });
    expect(screen.queryByTestId("ambient-glow-layer")).toBeNull();
    expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("false");
  });

  it("stays compatible with light/dark mode and artwork on/off", async () => {
    localStorage.setItem(STORAGE_KEY_AMBIENT_GLOW, "true");
    localStorage.setItem(STORAGE_KEY_MODE, "light");
    localStorage.setItem(STORAGE_KEY_PRESET, "cozy-room");
    localStorage.setItem(STORAGE_KEY_ARTWORK, "true");

    await act(async () => {
      renderThemeUI();
    });

    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true");
    expect(screen.getByTestId("ambient-glow-layer")).toBeTruthy();
    expect(document.querySelector(".workspace-backdrop img")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Switch to night mode" }));
    await waitFor(() => {
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(document.documentElement.getAttribute("data-theme-ambient")).toBe("true");
      expect(screen.getByTestId("ambient-glow-layer")).toBeTruthy();
    });

    // Turning artwork off keeps ambient glow visible.
    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    const artworkToggle = await screen.findByRole("switch", { name: "Background Artwork" });
    fireEvent.click(artworkToggle);
    await waitFor(() => {
      expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("false");
      expect(document.querySelector(".workspace-backdrop img")).toBeNull();
      expect(screen.getByTestId("ambient-glow-layer")).toBeTruthy();
    });
  });

  it("is strictly decorative and stays out of pointer and keyboard interaction", async () => {
    localStorage.setItem(STORAGE_KEY_AMBIENT_GLOW, "true");

    await act(async () => {
      renderThemeUI();
    });

    const backdrop = document.querySelector(".workspace-backdrop") as HTMLElement;
    const glow = screen.getByTestId("ambient-glow-layer");

    expect(backdrop.getAttribute("aria-hidden")).toBe("true");
    expect(backdrop.className).toContain("pointer-events-none");
    expect(backdrop.className).toContain("z-0");

    expect(glow.getAttribute("aria-hidden")).toBe("true");
    expect(glow.className).toContain("pointer-events-none");
    expect(glow.getAttribute("tabindex")).toBeNull();
    expect(glow.querySelectorAll("a,button,input,select,textarea,[tabindex]").length).toBe(0);
  });

  it("defines light, dark, and prefers-reduced-motion CSS rules for the ambient glow", () => {
    const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

    expect(css).toMatch(/\.workspace-ambient-glow\s*\{/);
    expect(css).toMatch(/\.dark\s+\.workspace-ambient-glow\s*\{/);
    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{\s*\.workspace-ambient-glow\s*\{[^}]*animation:\s*workspace-ambient-drift/,
    );
    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.workspace-ambient-glow\s*\{[^}]*animation:\s*none;/,
    );
  });
});
