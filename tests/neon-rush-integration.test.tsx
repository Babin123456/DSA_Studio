import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Scene } from "three";
import { MiniGames } from "@/components/arcade/MiniGames";
import type { Stats } from "@/components/arcade/catalog";
import { rush } from "@/components/arcade/rush";
import type { GameScene, World } from "@/components/arcade/scene";

const mockPause = vi.fn();
const mockSetPractice = vi.fn();
const mockDispose = vi.fn();
const mockTone = vi.fn();
let activeScene: GameScene | null = null;
let capturedUpdate: ((stats: Stats) => void) | null = null;
let capturedKey: ((code: string) => void) | null = null;
let capturedTap: ((x: number, y: number, drag: boolean) => void) | null = null;

vi.mock("@/components/arcade/engine", () => ({
  scenes: {
    bloom: vi.fn(),
    stack: vi.fn(),
    rush: (world: World) => {
      capturedUpdate = world.update;
      return rush(world);
    },
  },
  start: vi.fn(
    (
      _canvas: HTMLCanvasElement,
      createScene: (world: World) => GameScene,
      update: (stats: Stats) => void,
    ) => {
      const game = createScene({
        scene: new Scene(),
        tone: mockTone,
        reduced: false,
        update,
      });
      activeScene = game;
      capturedKey = game.key;
      capturedTap = game.tap;
      return {
        action: vi.fn(),
        pause: mockPause,
        setPractice: (value: boolean) => {
          mockSetPractice(value);
          game.setPractice?.(value);
        },
        setVolume: vi.fn(),
        sound: vi.fn(),
        dispose: mockDispose,
      };
    },
  ),
}));

describe("Neon Rush practice mode and Arcade UI integration", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    activeScene = null;
    capturedUpdate = null;
    capturedKey = null;
    capturedTap = null;
  });

  it("switches between untimed practice and scored run, displays shape cues and phone hints, and pauses on hidden tab", async () => {
    let hidden = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);

    render(<MiniGames />);
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    fireEvent.click(await screen.findByRole("button", { name: /Neon Rush/i }));

    await waitFor(() => {
      expect(screen.getByRole("region", { name: "Neon Rush mode and cues" })).toBeTruthy();
    });

    // Clear shape+symbol cues and visible mobile/keyboard control hint remain rendered
    expect(screen.getByText(/Barrier: dodge/i)).toBeTruthy();
    expect(screen.getByText(/Crystal: \+5 pts/i)).toBeTruthy();
    const controlHints = screen.getAllByText(/Tap left or right to switch lanes/i);
    expect(controlHints.some((el) => el.classList.contains("arcade-controls"))).toBe(true);

    // Switch to untimed practice mode without leaving the arcade
    const practiceBtn = screen.getByRole("button", { name: "Practice (untimed)" });
    fireEvent.click(practiceBtn);
    expect(mockSetPractice).toHaveBeenCalledWith(true);
    expect(practiceBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Practice · Untimed/i)).toBeTruthy();

    // Restart practice keeps practice mode active
    fireEvent.click(screen.getByRole("button", { name: "Restart practice" }));
    expect(mockSetPractice).toHaveBeenLastCalledWith(true);

    // Tab losing visibility pauses cleanly
    hidden = true;
    fireEvent(document, new Event("visibilitychange"));
    expect(await screen.findByText("Paused")).toBeTruthy();
    expect(mockPause).toHaveBeenCalledWith(true);

    // Resume and switch directly into a scored run without leaving the arcade
    hidden = false;
    fireEvent.click(screen.getByRole("button", { name: "Scored run" }));
    expect(mockSetPractice).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "Scored run" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.queryByText(/Practice · Untimed/i)).toBeNull();
  });

  it("collects a crystal in practice, starts a scored run without closing Arcade, and keeps initial score at zero", async () => {
    render(<MiniGames />);
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    fireEvent.click(await screen.findByRole("button", { name: /Neon Rush/i }));

    await waitFor(() => {
      expect(screen.getByRole("region", { name: "Neon Rush mode and cues" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Practice (untimed)" }));
    expect(screen.getByText(/Practice · Untimed/i)).toBeTruthy();
    expect(screen.getByText(/Crystal: practice \(no score\)/i)).toBeTruthy();

    // Advance Row 0 past the centered ship to collect the Row 0 crystal (crystal lane 0, chime at 660 -> 990 Hz).
    act(() => {
      for (let i = 1; i <= 34; i++) activeScene?.tick(0.05, i * 0.05);
    });
    expect(mockTone).toHaveBeenCalledWith(660, 0.4, 990);
    expect(document.querySelector(".arcade-score")?.textContent).toContain("Cleared 1");

    // Start a scored run directly without closing the Arcade dialog.
    fireEvent.click(screen.getByRole("button", { name: "Scored run" }));
    expect(screen.queryByText(/Practice · Untimed/i)).toBeNull();
    expect(screen.getByText(/Crystal: \+5 pts/i)).toBeTruthy();

    const hudScore = document.querySelector(".arcade-score");
    expect(hudScore?.textContent).toContain("Score 0");
    expect(screen.getByLabelText("3 lives")).toBeTruthy();
  });
});
