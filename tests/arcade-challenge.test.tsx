import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHALLENGE_SCHEMA_VERSION,
  buildChallengeUrl,
  encodeChallengeToken,
  parseChallengeFromSearch,
  parseChallengeToken,
} from "@/components/arcade/challenge";
import {
  HEAP_HARBOR_SAVE_KEY,
  ROUNDS,
  loadSavedHarborState,
  placeWaiting,
  saveHarborState,
  startRound,
} from "@/components/arcade/heap-harbor/engine";
import { MiniGames } from "@/components/arcade/MiniGames";

describe("Replayable arcade challenge links", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("round-trips versioned challenge identifiers deterministically across every Heap Harbor round", () => {
    for (const [roundIndex, round] of ROUNDS.entries()) {
      const token = encodeChallengeToken({ game: "heap-harbor", roundId: round.id });
      expect(token).toBe(`v${CHALLENGE_SCHEMA_VERSION}.heap-harbor.${round.id}`);

      const url = buildChallengeUrl("https://dsastudio.example/study?tab=notes", {
        game: "heap-harbor",
        roundId: round.id,
      });
      const parsed = parseChallengeFromSearch(new URL(url).search);
      expect(parsed).toEqual({
        status: "valid",
        challenge: {
          version: CHALLENGE_SCHEMA_VERSION,
          game: "heap-harbor",
          roundId: round.id,
          roundIndex,
          title: round.title,
        },
      });
    }
  });

  it("flags expired versions and malformed challenge tokens cleanly", () => {
    expect(parseChallengeToken("v2.heap-harbor.practice")).toMatchObject({
      status: "expired",
      version: 2,
    });
    expect(parseChallengeToken("v0.heap-harbor.practice")).toMatchObject({
      status: "expired",
      version: 0,
    });
    expect(parseChallengeToken("not-a-valid-token")).toMatchObject({ status: "invalid" });
    expect(parseChallengeToken("v1.unknown-game.practice")).toMatchObject({ status: "invalid" });
    expect(parseChallengeToken("v1.heap-harbor.deleted-round")).toMatchObject({
      status: "invalid",
    });
    expect(parseChallengeFromSearch("?other=1")).toEqual({ status: "none" });
    expect(parseChallengeFromSearch("?arcadeChallenge=")).toMatchObject({ status: "invalid" });
  });

  it("opens shared Heap Harbor round for a guest without overwriting an existing saved local run", async () => {
    // Seed a saved local run on Round 1 (insertion) with boats docked.
    let savedRun = startRound(1);
    savedRun = placeWaiting(savedRun);
    savedRun = placeWaiting(savedRun);
    saveHarborState(savedRun);
    const savedSnapshotJson = localStorage.getItem(HEAP_HARBOR_SAVE_KEY);
    expect(savedSnapshotJson).toBeTruthy();

    window.history.replaceState(null, "", "/?arcadeChallenge=v1.heap-harbor.ties");
    render(<MiniGames />);

    const dialog = await screen.findByRole("dialog");
    const harbor = await within(dialog).findByTestId("heap-harbor");
    expect(within(dialog).getByTestId("heap-harbor-shared-banner").textContent).toMatch(
      /Twin pennants/,
    );
    expect(within(harbor).getByRole("heading", { name: "Twin pennants" })).toBeTruthy();

    // Play a move in the shared challenge; local saved run must stay untouched.
    fireEvent.click(within(harbor).getByTestId("heap-harbor-place-action"));
    expect(harbor.getAttribute("data-heap")).toBe("3");
    expect(localStorage.getItem(HEAP_HARBOR_SAVE_KEY)).toBe(savedSnapshotJson);
    expect(loadSavedHarborState()?.roundIndex).toBe(1);
    expect(loadSavedHarborState()?.heap.map((b) => b.priority)).toEqual([6, 4]);

    // Switching back to the user's own saved round restores the preserved state.
    fireEvent.click(within(harbor).getByRole("button", { name: "Play your own round" }));
    expect(within(harbor).queryByTestId("heap-harbor-shared-banner")).toBeNull();
    expect(harbor.getAttribute("data-heap")).toBe("6,4");
  });

  it("copies share URL when clipboard works and shows manual fallback when clipboard fails", async () => {
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Permission denied"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    window.history.replaceState(null, "", "/?arcadeChallenge=v1.heap-harbor.dispatch");
    render(<MiniGames />);

    const dialog = await screen.findByRole("dialog");
    const harbor = await within(dialog).findByTestId("heap-harbor");
    const shareButton = within(harbor).getByTestId("heap-harbor-share");

    fireEvent.click(shareButton);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toContain("arcadeChallenge=v1.heap-harbor.dispatch");
    expect(within(harbor).getByTestId("heap-harbor-share-status").textContent).toMatch(/copied/i);

    fireEvent.click(shareButton);
    const fallback = await within(harbor).findByTestId("heap-harbor-share-fallback");
    const input = within(fallback).getByRole("textbox", {
      name: "Challenge link",
    }) as HTMLInputElement;
    expect(input.value).toContain("arcadeChallenge=v1.heap-harbor.dispatch");
  });

  it("strips originating route, query parameters, and hash when sharing from a non-root URL", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    window.history.replaceState(
      null,
      "",
      "/sheets/private-sheet-123?tab=notes&filter=dp&arcadeChallenge=v1.heap-harbor.dispatch#workspace-editor",
    );
    render(<MiniGames />);

    const dialog = await screen.findByRole("dialog");
    const harbor = await within(dialog).findByTestId("heap-harbor");
    fireEvent.click(within(harbor).getByTestId("heap-harbor-share"));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const shared = new URL(writeText.mock.calls[0][0]);
    expect(shared.origin).toBe(window.location.origin);
    expect(shared.pathname).toBe("/");
    expect(shared.hash).toBe("");
    expect(Array.from(shared.searchParams.entries())).toEqual([
      ["arcadeChallenge", "v1.heap-harbor.dispatch"],
    ]);
    expect(
      buildChallengeUrl("https://dsa.studio/problems?topic=graphs#row-4", {
        game: "heap-harbor",
        roundId: "ties",
      }),
    ).toBe("https://dsa.studio/?arcadeChallenge=v1.heap-harbor.ties");
  });

  it("recovers safely to playable Arcade entry for expired or malformed challenge links", async () => {
    window.history.replaceState(null, "", "/?arcadeChallenge=v99.heap-harbor.practice");
    const { unmount } = render(<MiniGames />);

    const dialog = await screen.findByRole("dialog");
    const alert = await within(dialog).findByTestId("arcade-challenge-recovery");
    expect(alert.textContent).toMatch(/v99/);

    fireEvent.click(within(alert).getByRole("button", { name: "Open Heap Harbor" }));
    expect(await within(dialog).findByTestId("heap-harbor")).toBeTruthy();
    expect(window.location.search).toBe("");
    unmount();

    window.history.replaceState(null, "", "/?arcadeChallenge=corrupt-link");
    render(<MiniGames />);
    const dialog2 = await screen.findByRole("dialog");
    const alert2 = await within(dialog2).findByTestId("arcade-challenge-recovery");
    expect(alert2.textContent).toMatch(/malformed/i);
    expect(within(dialog2).getByRole("heading", { name: "Mini games" })).toBeTruthy();
  });
});
