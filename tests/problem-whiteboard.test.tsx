import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  whiteboard: "",
  setWhiteboard: vi.fn(() => true),
}));

vi.mock("../src/lib/progress-store", () => ({
  useProgressEntry: () => ({ whiteboard: mocks.whiteboard }),
  useProgressAccess: () => ({ ready: true, owner: "guest" }),
  useProgressActions: () => ({ setWhiteboard: mocks.setWhiteboard }),
}));

import { ProblemWhiteboard } from "../src/components/ProblemWhiteboard";

const context = {
  setTransform: vi.fn(),
  clearRect: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
};
const pointerCaptureDescriptor = Object.getOwnPropertyDescriptor(
  HTMLCanvasElement.prototype,
  "setPointerCapture",
);

beforeEach(() => {
  mocks.whiteboard = "";
  mocks.setWhiteboard.mockClear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  Object.defineProperty(HTMLCanvasElement.prototype, "setPointerCapture", {
    configurable: true,
    value: vi.fn(),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 500,
    bottom: 300,
    width: 500,
    height: 300,
    toJSON: () => ({}),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (pointerCaptureDescriptor) {
    Object.defineProperty(
      HTMLCanvasElement.prototype,
      "setPointerCapture",
      pointerCaptureDescriptor,
    );
  } else {
    delete (HTMLCanvasElement.prototype as { setPointerCapture?: unknown }).setPointerCapture;
  }
});

describe("problem whiteboard", () => {
  it("opens from the problem action and saves a completed stroke to that problem", () => {
    render(<ProblemWhiteboard problemId="two-sum" problemTitle="Two Sum" />);
    fireEvent.click(screen.getByRole("button", { name: "Open whiteboard for Two Sum" }));

    const canvas = document.querySelector("canvas");
    if (!canvas) throw new Error("Whiteboard canvas was not rendered.");
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 25, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 25, clientY: 30 });

    expect(mocks.setWhiteboard).toHaveBeenCalledTimes(1);
    expect(mocks.setWhiteboard).toHaveBeenCalledWith(
      "two-sum",
      expect.stringContaining('"tool":"pen"'),
    );
    expect(screen.getByRole("status").textContent).toBe("Saved to this problem.");
  });

  it("offers a visible whiteboard action even when no drawing exists", () => {
    render(<ProblemWhiteboard problemId="two-sum" problemTitle="Two Sum" />);

    const button = screen.getByRole("button", { name: "Open whiteboard for Two Sum" });
    expect(button.isConnected).toBe(true);
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });
});
