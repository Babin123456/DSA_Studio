import * as Dialog from "@radix-ui/react-dialog";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Arcade } from "@/components/arcade/Arcade";
import type { Stats } from "@/components/arcade/catalog";

const player = vi.hoisted(() => ({
  pause: vi.fn(),
  sound: vi.fn(),
  setVolume: vi.fn(),
  setCalm: vi.fn(),
  dispose: vi.fn(),
  update: vi.fn<(stats: Stats) => void>(),
}));

vi.mock("@/components/arcade/engine", () => ({
  scenes: { bloom: {}, rush: {}, stack: {} },
  start: (_canvas: HTMLCanvasElement, _scene: unknown, update: (stats: Stats) => void) => {
    player.update.mockImplementation(update);
    return player;
  },
}));
vi.mock("@/components/arcade/farm/farm", () => ({ farm: {} }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(["Pocket Earth", "Bubble Bloom", "Sky Stack", "Neon Rush"])(
  "waits for an explicit start in %s and pauses on motion preference changes",
  async (name) => {
    const query = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal("matchMedia", () => query);
    render(
      <Dialog.Root open>
        <Arcade />
      </Dialog.Root>,
    );
    fireEvent.click(screen.getByText(name));
    const start = await screen.findByRole("button", { name: "Start game" });
    expect(player.pause).toHaveBeenLastCalledWith(true);
    expect(document.activeElement).toBe(start);
    fireEvent.click(start);
    expect(player.pause).toHaveBeenLastCalledWith(false);
    const canvas = document.querySelector("canvas")!;
    expect(document.activeElement).toBe(canvas);
    act(() => player.update({ score: 12, lives: 2 }));
    const summary = document.getElementById(canvas.getAttribute("aria-describedby")!);
    expect(summary?.textContent).toContain("12");
    expect(summary?.textContent).toContain("Lives remaining: 2");
    for (const matches of [false, true]) {
      act(() => {
        query.matches = matches;
        query.dispatchEvent(new Event("change"));
      });
    }
    expect(player.pause).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("button", { name: "Resume" })).toBe(document.activeElement);
  },
);
