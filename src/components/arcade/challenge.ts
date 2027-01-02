import { ROUNDS } from "./heap-harbor/engine";

export const CHALLENGE_PARAM = "arcadeChallenge";
export const CHALLENGE_SCHEMA_VERSION = 1;
export const GUEST_ARCADE_PATH = "/";

export type ChallengeGameId = "heap-harbor";

export interface ArcadeChallenge {
  version: number;
  game: ChallengeGameId;
  roundId: string;
  roundIndex: number;
  title: string;
}

export type ChallengeParseResult =
  | { status: "none" }
  | { status: "valid"; challenge: ArcadeChallenge }
  | { status: "expired"; version: number; reason: string }
  | { status: "invalid"; reason: string };

const TOKEN_PATTERN = /^v(\d+)\.([a-z0-9-]+)\.([a-z0-9-]+)$/;

export function encodeChallengeToken(input: { game: ChallengeGameId; roundId: string }): string {
  return `v${CHALLENGE_SCHEMA_VERSION}.${input.game}.${input.roundId}`;
}

export function buildChallengeUrl(
  baseHref: string,
  input: { game: ChallengeGameId; roundId: string },
): string {
  const url = new URL(GUEST_ARCADE_PATH, baseHref);
  url.search = "";
  url.hash = "";
  url.searchParams.set(CHALLENGE_PARAM, encodeChallengeToken(input));
  return url.toString();
}

export function parseChallengeToken(rawToken: string): ChallengeParseResult {
  const trimmed = rawToken.trim();
  const match = TOKEN_PATTERN.exec(trimmed);
  if (!match) {
    return {
      status: "invalid",
      reason: "That challenge link is malformed or incomplete. Choose any game below to play.",
    };
  }

  const version = Number(match[1]);
  const game = match[2];
  const roundId = match[3];

  if (!Number.isSafeInteger(version) || version !== CHALLENGE_SCHEMA_VERSION) {
    return {
      status: "expired",
      version,
      reason: `This challenge link uses puzzle version v${match[1]}, which is no longer active (current: v${CHALLENGE_SCHEMA_VERSION}). Start a fresh round below.`,
    };
  }

  if (game !== "heap-harbor") {
    return {
      status: "invalid",
      reason: "This challenge link names an unrecognized mini game. Pick a game below to play.",
    };
  }

  const roundIndex = ROUNDS.findIndex((item) => item.id === roundId);
  if (roundIndex < 0) {
    return {
      status: "invalid",
      reason:
        "This challenge link references an unknown Heap Harbor round. Start a fresh puzzle below.",
    };
  }

  return {
    status: "valid",
    challenge: {
      version: CHALLENGE_SCHEMA_VERSION,
      game: "heap-harbor",
      roundId,
      roundIndex,
      title: ROUNDS[roundIndex].title,
    },
  };
}

export function parseChallengeFromSearch(search: string): ChallengeParseResult {
  const params = new URLSearchParams(search);
  if (!params.has(CHALLENGE_PARAM)) {
    return { status: "none" };
  }
  const value = params.get(CHALLENGE_PARAM) ?? "";
  return parseChallengeToken(value);
}

export function clearChallengeFromLocation(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(CHALLENGE_PARAM)) return;
    url.searchParams.delete(CHALLENGE_PARAM);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  } catch {
    // Ignore restricted history APIs in embedded or mocked environments.
  }
}
