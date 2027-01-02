import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeBackground } from "@/components/ThemeBackground";
import { ThemeSelector } from "@/components/ThemeSelector";
import {
  CUSTOM_BACKGROUND_SYNC_KEY,
  MAX_BACKGROUND_BYTES,
  computeTargetDimensions,
  validateBackgroundFile,
  type StoredCustomBackground,
} from "@/lib/custom-background";
import { ThemeProvider, useTheme } from "@/lib/theme";

const storageState = vi.hoisted(() => ({
  stored: null as StoredCustomBackground | null,
  loadError: null as Error | null,
  saveError: null as Error | null,
  saveGate: null as Promise<void> | null,
  prepareError: null as Error | null,
  prepareGate: null as Promise<void> | null,
  nextUrlId: 0,
}));

vi.mock("@/lib/custom-background", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/custom-background")>();
  return {
    ...actual,
    prepareCustomBackground: vi.fn(async (file: File) => {
      if (storageState.prepareGate) await storageState.prepareGate;
      actual.validateBackgroundFile(file);
      if (storageState.prepareError) throw storageState.prepareError;
      return {
        blob: file,
        previewUrl: `blob:preview-${++storageState.nextUrlId}`,
        name: file.name,
        width: 1280,
        height: 720,
      };
    }),
    loadCustomBackground: vi.fn(async () => {
      if (storageState.loadError) throw storageState.loadError;
      return storageState.stored;
    }),
    saveCustomBackground: vi.fn(async (record: StoredCustomBackground) => {
      if (storageState.saveGate) await storageState.saveGate;
      if (storageState.saveError) throw storageState.saveError;
      storageState.stored = record;
    }),
    deleteCustomBackground: vi.fn(async () => {
      storageState.stored = null;
    }),
  };
});

function renderAppearance() {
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
  storageState.stored = null;
  storageState.loadError = null;
  storageState.saveError = null;
  storageState.saveGate = null;
  storageState.prepareError = null;
  storageState.prepareGate = null;
  storageState.nextUrlId = 0;

  let created = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:saved-${++created}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("custom-background validation and resizing helpers", () => {
  it("validates supported static image types and max file size", () => {
    expect(() => validateBackgroundFile(new File([], "empty.png", { type: "image/png" }))).toThrow(
      /empty/i,
    );
    expect(() =>
      validateBackgroundFile(new File(["gif"], "anim.gif", { type: "image/gif" })),
    ).toThrow(/Unsupported file format/);
    expect(() =>
      validateBackgroundFile(new File(["svg"], "vec.svg", { type: "image/svg+xml" })),
    ).toThrow(/Unsupported file format/);

    const oversized = new File([new Uint8Array(MAX_BACKGROUND_BYTES + 1)], "huge.jpg", {
      type: "image/jpeg",
    });
    expect(() => validateBackgroundFile(oversized)).toThrow(/too large/i);

    expect(() =>
      validateBackgroundFile(new File(["ok"], "wall.webp", { type: "image/webp" })),
    ).not.toThrow();
  });

  it("resizes large images proportionally while keeping smaller ones unchanged", () => {
    expect(computeTargetDimensions(1280, 720)).toEqual({ width: 1280, height: 720 });
    expect(computeTargetDimensions(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(computeTargetDimensions(2160, 3840)).toEqual({ width: 1080, height: 1920 });
  });

  it("handles real prepareCustomBackground decode errors and OffscreenCanvas resizing", async () => {
    const actual =
      await vi.importActual<typeof import("@/lib/custom-background")>("@/lib/custom-background");

    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockRejectedValueOnce(new Error("corrupt image bytes")),
    );
    await expect(
      actual.prepareCustomBackground(new File(["bad"], "corrupt.png", { type: "image/png" })),
    ).rejects.toThrow(/Could not read this image/);

    const close = vi.fn();
    const drawImage = vi.fn();
    const resizedBlob = new Blob(["resized"], { type: "image/webp" });
    const convertToBlob = vi.fn().mockResolvedValueOnce(resizedBlob);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValueOnce({ width: 3840, height: 2160, close }),
    );
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext() {
          return { drawImage };
        }
        convertToBlob = convertToBlob;
      },
    );

    const prepared = await actual.prepareCustomBackground(
      new File(["raw"], "photo.jpg", { type: "image/jpeg" }),
    );
    expect(prepared.width).toBe(1920);
    expect(prepared.height).toBe(1080);
    expect(prepared.blob).toBe(resizedBlob);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1920, 1080);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("Custom background in Theme Library", () => {
  it("shows validation errors without replacing the current background", async () => {
    storageState.stored = {
      blob: new File(["existing"], "existing.png", { type: "image/png" }),
      name: "existing.png",
      width: 800,
      height: 600,
      updatedAt: 1,
    };
    renderAppearance();

    await waitFor(() =>
      expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    expect(screen.getByText("Stays on this device.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    const input = screen.getByLabelText("Choose custom background image") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["bad"], "bad.gif", { type: "image/gif" })] },
    });

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Unsupported file format"),
    );
    expect(document.querySelector('img[src="blob:saved-1"]')).toBeTruthy();
  });

  it("previews before applying, persists across reload, toggles artwork, and removes cleanly", async () => {
    const view = renderAppearance();
    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));

    const input = screen.getByLabelText("Choose custom background image") as HTMLInputElement;
    const validFile = new File(["png-bytes"], "desk.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [validFile] } });

    const preview = (await screen.findByAltText("Custom background preview")) as HTMLImageElement;
    expect(preview.getAttribute("src")).toBe("blob:preview-1");
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByAltText("Custom background preview")).toBeNull();

    fireEvent.change(input, { target: { files: [validFile] } });
    await screen.findByAltText("Custom background preview");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Replace" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true");
    expect(document.querySelector('img[src="blob:saved-1"]')).toBeTruthy();

    const toggle = screen.getByRole("switch", { name: /Background Artwork/i });
    fireEvent.click(toggle);
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("false");
    expect(document.querySelector('[aria-hidden="true"] img[src="blob:saved-1"]')).toBeNull();
    expect(screen.getByAltText("Current custom background")).toBeTruthy();

    fireEvent.click(toggle);
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true");
    expect(document.querySelector('[aria-hidden="true"] img[src="blob:saved-1"]')).toBeTruthy();

    // Simulate reload by unmounting and remounting ThemeProvider.
    view.unmount();
    renderAppearance();
    await waitFor(() =>
      expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true"),
    );
    expect(document.querySelector('img[src="blob:saved-2"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("false"),
    );
    expect(screen.getByRole("button", { name: "Choose image" })).toBeTruthy();
  });

  it("keeps the current background available if saving to device storage fails", async () => {
    storageState.stored = {
      blob: new File(["existing"], "existing.png", { type: "image/png" }),
      name: "existing.png",
      width: 800,
      height: 600,
      updatedAt: 1,
    };
    renderAppearance();

    await waitFor(() => expect(document.querySelector('img[src="blob:saved-1"]')).toBeTruthy());

    storageState.saveError = new Error(
      "Could not save this image on this device. Free up browser storage and try again.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    const input = screen.getByLabelText("Choose custom background image") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["new"], "new.webp", { type: "image/webp" })] },
    });

    await screen.findByAltText("Custom background preview");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Could not save this image"),
    );
    expect(document.querySelector('img[src="blob:saved-1"]')).toBeTruthy();
  });

  it("revokes late preview URLs if the Theme Library closes while processing", async () => {
    let release = () => {};
    storageState.prepareGate = new Promise((resolve) => {
      release = resolve;
    });

    renderAppearance();
    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));

    const input = screen.getByLabelText("Choose custom background image") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["slow"], "slow.png", { type: "image/png" })] },
    });

    expect(screen.getByRole("status").textContent).toContain("Processing image");

    // Close the popover before processing finishes.
    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    release();

    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1"));
    expect(screen.queryByAltText("Custom background preview")).toBeNull();
  });

  it("retains the current background when a cross-tab refresh read fails", async () => {
    storageState.stored = {
      blob: new File(["existing"], "existing.png", { type: "image/png" }),
      name: "existing.png",
      width: 800,
      height: 600,
      updatedAt: 1,
    };
    renderAppearance();

    await waitFor(() =>
      expect(document.querySelector('[aria-hidden="true"] img[src="blob:saved-1"]')).toBeTruthy(),
    );

    storageState.loadError = new Error("IndexedDB read failed");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: CUSTOM_BACKGROUND_SYNC_KEY }));
    });

    expect(document.querySelector('[aria-hidden="true"] img[src="blob:saved-1"]')).toBeTruthy();
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith("blob:saved-1");
  });

  it("applies root dark class before descendant passive effects read DOM attributes", () => {
    const observed: Array<{ mode: string; hasDarkClass: boolean }> = [];

    function ThemeConsumer() {
      const { mode } = useTheme();
      useEffect(() => {
        observed.push({
          mode,
          hasDarkClass: document.documentElement.classList.contains("dark"),
        });
      }, [mode]);
      return null;
    }

    render(
      <ThemeProvider>
        <ThemeConsumer />
        <ThemeSelector />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch to night mode" }));
    expect(observed.at(-1)).toEqual({ mode: "dark", hasDarkClass: true });
  });

  it("disables the hidden file input during save, avoids leaking URLs if unmounted mid-save, and restores with artwork enabled", async () => {
    localStorage.setItem("dsa-studio-theme-artwork", "false");
    let releaseSave = () => {};
    storageState.saveGate = new Promise((resolve) => {
      releaseSave = resolve;
    });

    const view = renderAppearance();
    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));

    const input = screen.getByLabelText("Choose custom background image") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["img"], "img.png", { type: "image/png" })] },
    });
    await screen.findByAltText("Custom background preview");

    const createCallsBeforeApply = vi.mocked(URL.createObjectURL).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(
      (screen.getByLabelText("Choose custom background image") as HTMLInputElement).disabled,
    ).toBe(true);

    view.unmount();
    releaseSave();
    await act(async () => {
      await Promise.resolve();
    });

    expect(vi.mocked(URL.createObjectURL).mock.calls.length).toBe(createCallsBeforeApply);
    expect(localStorage.getItem("dsa-studio-theme-artwork")).toBe("true");

    renderAppearance();
    await waitFor(() =>
      expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true"),
    );
    expect(document.querySelector('[aria-hidden="true"] img[src^="blob:saved-"]')).toBeTruthy();
  });

  it("syncs artwork activation across tabs and preserves artwork toggles made during a pending Apply", async () => {
    localStorage.setItem("dsa-studio-theme-artwork", "false");
    storageState.stored = {
      blob: new File(["existing"], "existing.png", { type: "image/png" }),
      name: "existing.png",
      width: 800,
      height: 600,
      updatedAt: 1,
    };
    renderAppearance();

    await waitFor(() =>
      expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("false"),
    );

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: "dsa-studio-theme-artwork", newValue: "true" }),
      );
    });

    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true");
    expect(document.querySelector('[aria-hidden="true"] img[src^="blob:saved-"]')).toBeTruthy();

    cleanup();

    localStorage.setItem("dsa-studio-theme-artwork", "true");
    let releaseSave = () => {};
    storageState.saveGate = new Promise((resolve) => {
      releaseSave = resolve;
    });

    renderAppearance();
    await waitFor(() =>
      expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    const input = screen.getByLabelText("Choose custom background image") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["img"], "img.png", { type: "image/png" })] },
    });
    await screen.findByAltText("Custom background preview");

    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.click(screen.getByRole("switch", { name: /Background Artwork/i }));
    expect(localStorage.getItem("dsa-studio-theme-artwork")).toBe("false");

    releaseSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "Replace" })).toBeTruthy());

    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("false");
    expect(localStorage.getItem("dsa-studio-theme-artwork")).toBe("false");
  });
});

describe("Christmas theme preset", () => {
  it("lists Christmas with thumbnails, swaps day/night artwork, toggles cleanly, and respects custom backgrounds", async () => {
    localStorage.setItem("dsa-sheet-theme", "light");
    renderAppearance();

    fireEvent.click(screen.getByRole("button", { name: "Open theme library" }));
    const christmasCard = screen.getByRole("button", { name: /Christmas/i });
    expect(christmasCard).toBeTruthy();

    const thumb = christmasCard.querySelector("img") as HTMLImageElement;
    expect(thumb).toBeTruthy();
    expect(thumb.getAttribute("src")).toBe("/themes/christmas/thumb-day.webp");

    // No full-size preset artwork is mounted while Clean Slate is selected.
    expect(document.querySelector('[aria-hidden="true"] img[src^="/themes/"]')).toBeNull();

    // Selecting Christmas mounts only the active mode's full-size artwork.
    fireEvent.click(christmasCard);
    expect(document.documentElement.getAttribute("data-theme")).toBe("christmas");
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true");
    const dayImgs = document.querySelectorAll('[aria-hidden="true"] img[src^="/themes/"]');
    expect(dayImgs).toHaveLength(1);
    expect(dayImgs[0].getAttribute("src")).toBe("/themes/christmas/day.webp");

    // Switching to night mode swaps to the night artwork and thumbnail.
    fireEvent.click(screen.getByRole("button", { name: "Switch to night mode" }));
    expect(thumb.getAttribute("src")).toBe("/themes/christmas/thumb-night.webp");
    const nightImgs = document.querySelectorAll('[aria-hidden="true"] img[src^="/themes/"]');
    expect(nightImgs).toHaveLength(1);
    expect(nightImgs[0].getAttribute("src")).toBe("/themes/christmas/night.webp");

    // Toggling Background Artwork off removes the image while retaining data-theme="christmas".
    const artworkToggle = screen.getByRole("switch", { name: /Background Artwork/i });
    fireEvent.click(artworkToggle);
    expect(document.documentElement.getAttribute("data-theme")).toBe("christmas");
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("false");
    expect(document.querySelector('[aria-hidden="true"] img[src^="/themes/"]')).toBeNull();

    // Re-enabling artwork restores the night background.
    fireEvent.click(artworkToggle);
    expect(document.documentElement.getAttribute("data-theme-artwork")).toBe("true");
    expect(
      document.querySelector('[aria-hidden="true"] img[src="/themes/christmas/night.webp"]'),
    ).toBeTruthy();

    // Custom background precedence overrides the preset artwork.
    cleanup();
    storageState.stored = {
      blob: new File(["existing"], "existing.png", { type: "image/png" }),
      name: "existing.png",
      width: 800,
      height: 600,
      updatedAt: 1,
    };
    localStorage.setItem("dsa-studio-theme-preset", "christmas");
    renderAppearance();
    await waitFor(() =>
      expect(document.querySelector('[aria-hidden="true"] img[src^="blob:saved-"]')).toBeTruthy(),
    );
    expect(document.querySelector('[aria-hidden="true"] img[src^="/themes/"]')).toBeNull();
  });
});
