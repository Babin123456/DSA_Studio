export interface Boat {
  id: string;
  name: string;
  priority: number;
  cargo: string;
}

export type RoundAction = { type: "insert"; boat: Boat } | { type: "dispatch" };

export interface RoundDef {
  id: string;
  title: string;
  mood: string;
  summary: string;
  tutorial: boolean;
  startHeap: Boat[];
  actions: RoundAction[];
}

export type Phase = "place" | "restore" | "dispatch" | "complete";
export type Tone = "info" | "good" | "warn";
export type FocusDir = "up" | "down" | "left" | "right";

export interface HarborState {
  roundIndex: number;
  heap: Boat[];
  waiting: Boat | null;
  remaining: RoundAction[];
  dispatched: Boat[];
  phase: Phase;
  selected: number | null;
  focus: number;
  message: string;
  tone: Tone;
  legalSwaps: number;
  illegalMoves: number;
}

export function boat(id: string, name: string, priority: number, cargo: string): Boat {
  return { id, name, priority, cargo };
}

export const ROUNDS: readonly RoundDef[] = [
  {
    id: "practice",
    title: "Practice harbor",
    mood: "Untimed tutorial",
    summary: "Dock three boats, see how the list and the tree match, then send the first boat out.",
    tutorial: true,
    startHeap: [],
    actions: [
      { type: "insert", boat: boat("p-4", "Lantern", 4, "Lamps") },
      { type: "insert", boat: boat("p-7", "Kelp Run", 7, "Rope") },
      { type: "insert", boat: boat("p-2", "Tide Bell", 2, "Charts") },
      { type: "dispatch" },
    ],
  },
  {
    id: "insertion",
    title: "Incoming tide",
    mood: "Insertion",
    summary:
      "Five cargo boats arrive. Place each one in the next open berth, then move smaller numbers up.",
    tutorial: false,
    startHeap: [],
    actions: [
      { type: "insert", boat: boat("i-6", "Amber", 6, "Spice") },
      { type: "insert", boat: boat("i-4", "Northwind", 4, "Tea") },
      { type: "insert", boat: boat("i-8", "Gull", 8, "Salt") },
      { type: "insert", boat: boat("i-2", "Beacon", 2, "Mail") },
      { type: "insert", boat: boat("i-5", "Pebble", 5, "Fruit") },
    ],
  },
  {
    id: "dispatch",
    title: "Clear the channel",
    mood: "Dispatch",
    summary:
      "The boats are already in order. Send the root boat out, then settle the boat that takes its place.",
    tutorial: false,
    startHeap: [
      boat("d-1", "Pilot", 1, "Charts"),
      boat("d-3", "Heron", 3, "Nets"),
      boat("d-2", "Skiff", 2, "Ice"),
      boat("d-7", "Barge", 7, "Timber"),
      boat("d-4", "Cutter", 4, "Oil"),
    ],
    actions: [{ type: "dispatch" }, { type: "dispatch" }, { type: "dispatch" }],
  },
  {
    id: "ties",
    title: "Twin pennants",
    mood: "Tied priorities",
    summary:
      "Some boats share the same number. A parent can sit above a child with the same priority.",
    tutorial: false,
    startHeap: [],
    actions: [
      { type: "insert", boat: boat("t-3a", "Twin A", 3, "Silk") },
      { type: "insert", boat: boat("t-5", "Harbor Cat", 5, "Dye") },
      { type: "insert", boat: boat("t-3b", "Twin B", 3, "Silk") },
      { type: "insert", boat: boat("t-1", "Flagship", 1, "Seals") },
      { type: "insert", boat: boat("t-3c", "Twin C", 3, "Silk") },
      { type: "dispatch" },
    ],
  },
  {
    id: "night",
    title: "Night tide",
    mood: "Harbor watch",
    summary:
      "A mixed watch: dock a few boats, send one out, then take another arrival with a matching number.",
    tutorial: false,
    startHeap: [],
    actions: [
      { type: "insert", boat: boat("n-4a", "Moth", 4, "Tea") },
      { type: "insert", boat: boat("n-6", "Drift", 6, "Salt") },
      { type: "insert", boat: boat("n-2", "Wick", 2, "Oil") },
      { type: "dispatch" },
      { type: "insert", boat: boat("n-4b", "Moth Two", 4, "Tea") },
      { type: "insert", boat: boat("n-1", "Harbor Light", 1, "Charts") },
      { type: "dispatch" },
    ],
  },
];

export function parentIndex(index: number): number {
  return Math.floor((index - 1) / 2);
}

export function leftIndex(index: number): number {
  return index * 2 + 1;
}

export function rightIndex(index: number): number {
  return index * 2 + 2;
}

export function isParentChild(a: number, b: number): boolean {
  if (a === b || a < 0 || b < 0) return false;
  const child = Math.max(a, b);
  const parent = Math.min(a, b);
  return parentIndex(child) === parent;
}

export function isMinHeap(heap: readonly Boat[]): boolean {
  for (let i = 1; i < heap.length; i++) {
    if (heap[parentIndex(i)].priority > heap[i].priority) return false;
  }
  return true;
}

export function heapPriorities(heap: readonly Boat[]): number[] {
  return heap.map((item) => item.priority);
}

export function findHeapBreak(heap: readonly Boat[]): { parent: number; child: number } | null {
  for (let i = 1; i < heap.length; i++) {
    const parent = parentIndex(i);
    if (heap[parent].priority > heap[i].priority) return { parent, child: i };
  }
  return null;
}

function cloneBoats(heap: readonly Boat[]): Boat[] {
  return heap.map((item) => ({ ...item }));
}

function introMessage(round: RoundDef): string {
  if (round.tutorial) {
    return "Take your time. Smaller numbers leave first. Berth 0 is the root, and berth i has children in 2i+1 and 2i+2.";
  }
  return `${round.title}. ${round.summary}`;
}

function completeMessage(round: RoundDef): string {
  if (round.tutorial) {
    return "Practice is done. The berth list and the tree always show the same boats in the same places.";
  }
  return `${round.title} is done. Every boat above another had a smaller or equal priority.`;
}

export function settle(state: HarborState): HarborState {
  const round = ROUNDS[state.roundIndex];
  if (state.waiting) {
    return { ...state, phase: "place" };
  }
  if (!isMinHeap(state.heap)) {
    const broken = findHeapBreak(state.heap);
    const detail = broken
      ? ` Berth ${broken.parent} has ${state.heap[broken.parent].priority}, which is larger than berth ${broken.child} with ${state.heap[broken.child].priority}.`
      : "";
    return {
      ...state,
      phase: "restore",
      message:
        state.tone === "warn"
          ? state.message
          : `The harbor is out of order.${detail} Swap a boat with the one above it when the lower boat has the smaller number.`,
      tone: state.tone === "warn" ? "warn" : "info",
    };
  }
  if (state.remaining.length === 0) {
    return {
      ...state,
      phase: "complete",
      waiting: null,
      selected: null,
      message: completeMessage(round),
      tone: "good",
    };
  }
  const next = state.remaining[0];
  if (next.type === "insert") {
    return {
      ...state,
      waiting: { ...next.boat },
      remaining: state.remaining.slice(1),
      phase: "place",
      selected: null,
      message: `${next.boat.name} arrived with priority ${next.boat.priority}. Place it in berth ${state.heap.length}, the next open space.`,
      tone: "info",
    };
  }
  const root = state.heap[0];
  return {
    ...state,
    phase: "dispatch",
    selected: null,
    focus: 0,
    message: root
      ? `The harbor is ready. Send ${root.name} out from the root. Its priority is ${root.priority}.`
      : "The harbor is empty.",
    tone: "info",
  };
}

export function startRound(roundIndex: number): HarborState {
  const index = Math.max(0, Math.min(roundIndex, ROUNDS.length - 1));
  const round = ROUNDS[index];
  const started = settle({
    roundIndex: index,
    heap: cloneBoats(round.startHeap),
    waiting: null,
    remaining: round.actions.map((action) =>
      action.type === "insert"
        ? { type: "insert", boat: { ...action.boat } }
        : { type: "dispatch" },
    ),
    dispatched: [],
    phase: "place",
    selected: null,
    focus: 0,
    message: introMessage(round),
    tone: "info",
    legalSwaps: 0,
    illegalMoves: 0,
  });
  if (!round.tutorial) return started;
  return {
    ...started,
    message: `${introMessage(round)} ${started.message}`,
  };
}

export function createGame(): HarborState {
  return startRound(0);
}

export function placeWaiting(state: HarborState): HarborState {
  if (state.phase === "complete") return state;
  if (!state.waiting) {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      message:
        "No boat is waiting at the quay. Put the harbor back in order, or send a boat out when the lighthouse is clear.",
      tone: "warn",
    };
  }
  const placed = state.waiting;
  const heap = [...state.heap, placed];
  const next: HarborState = {
    ...state,
    heap,
    waiting: null,
    selected: heap.length - 1,
    focus: heap.length - 1,
    legalSwaps: state.legalSwaps,
    message: `${placed.name} docked in berth ${heap.length - 1}.`,
    tone: "good",
  };
  const settled = settle(next);
  if (settled.phase === "restore") {
    return {
      ...settled,
      message: `${placed.name} docked in berth ${heap.length - 1}. Priority ${placed.priority} is smaller than the boat above it, so swap it upward.`,
      tone: "info",
    };
  }
  if (settled.phase === "place" || settled.phase === "dispatch" || settled.phase === "complete") {
    return {
      ...settled,
      message:
        settled.phase === "complete"
          ? settled.message
          : `${placed.name} docked in berth ${heap.length - 1}. The harbor is still in order.`,
      tone: "good",
    };
  }
  return settled;
}

function swapBoats(heap: Boat[], a: number, b: number): Boat[] {
  const next = heap.slice();
  const tmp = next[a];
  next[a] = next[b];
  next[b] = tmp;
  return next;
}

export function trySwap(state: HarborState, a: number, b: number): HarborState {
  if (state.phase === "complete") return state;
  if (state.waiting) {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      message: `Dock ${state.waiting.name} in the next open berth before swapping boats.`,
      tone: "warn",
    };
  }
  if (a < 0 || b < 0 || a >= state.heap.length || b >= state.heap.length) {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      message: "Choose two occupied berths.",
      tone: "warn",
    };
  }
  if (a === b) {
    return { ...state, selected: null, message: "Selection cleared.", tone: "info" };
  }
  if (!isParentChild(a, b)) {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      selected: a,
      message: `Berths ${a} and ${b} are not a parent and child. You can only swap a boat with the one above it or one of the boats below it.`,
      tone: "warn",
    };
  }

  const parent = Math.min(a, b) === a && parentIndex(b) === a ? a : parentIndex(Math.max(a, b));
  const child = parent === a ? b : a;
  const parentBoat = state.heap[parent];
  const childBoat = state.heap[child];
  const swapped = swapBoats(state.heap, parent, child);

  if (swapped[parent].priority > swapped[child].priority) {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      selected: parent,
      focus: child,
      message: `That swap is not allowed. It would put ${childBoat.priority} above ${parentBoat.priority}. A parent boat needs a priority that is smaller or the same as its children, so ${parentBoat.name} stays above ${childBoat.name}.`,
      tone: "warn",
    };
  }

  const tied = parentBoat.priority === childBoat.priority;
  const next: HarborState = {
    ...state,
    heap: swapped,
    selected: parent,
    focus: parent,
    legalSwaps: state.legalSwaps + 1,
    message: tied
      ? `That swap is allowed. ${parentBoat.name} and ${childBoat.name} share priority ${parentBoat.priority}, so they can trade places.`
      : `That swap is allowed. ${childBoat.name} (${childBoat.priority}) moved up, and ${parentBoat.name} (${parentBoat.priority}) moved down.`,
    tone: "good",
  };
  const settled = settle(next);
  if (settled.phase === "restore") {
    return {
      ...settled,
      message: `${next.message} The harbor still needs another swap.`,
      tone: "good",
    };
  }
  if (settled.tone !== "warn") {
    return { ...settled, message: `${next.message} ${settled.message}`, tone: "good" };
  }
  return settled;
}

export function dispatchRoot(state: HarborState): HarborState {
  if (state.phase === "complete") return state;
  if (state.waiting) {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      message: `Place ${state.waiting.name} before dispatching.`,
      tone: "warn",
    };
  }
  if (!isMinHeap(state.heap)) {
    const broken = findHeapBreak(state.heap);
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      message: broken
        ? `You cannot send a boat out yet. Berth ${broken.parent} has priority ${state.heap[broken.parent].priority}, which is larger than berth ${broken.child}.`
        : "You cannot send a boat out until the harbor is back in order.",
      tone: "warn",
    };
  }
  if (state.phase !== "dispatch" || state.remaining[0]?.type !== "dispatch") {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      message:
        "This round is still waiting for the next arrival. Send a boat out when the lighthouse asks for it.",
      tone: "warn",
    };
  }
  if (state.heap.length === 0) {
    return {
      ...state,
      illegalMoves: state.illegalMoves + 1,
      message: "There is no boat at the root to dispatch.",
      tone: "warn",
    };
  }

  const sailing = state.heap[0];
  let heap: Boat[];
  if (state.heap.length === 1) {
    heap = [];
  } else {
    const last = state.heap[state.heap.length - 1];
    heap = [last, ...state.heap.slice(1, -1)];
  }

  const next: HarborState = {
    ...state,
    heap,
    remaining: state.remaining.slice(1),
    dispatched: [...state.dispatched, sailing],
    selected: heap.length ? 0 : null,
    focus: 0,
    message:
      heap.length === 0
        ? `${sailing.name} left with priority ${sailing.priority}.`
        : `${sailing.name} left with priority ${sailing.priority}. ${heap[0].name} moved from the last berth to the root.`,
    tone: "good",
  };
  const settled = settle(next);
  if (settled.phase === "restore") {
    return {
      ...settled,
      message: `${next.message} Swap downward until every boat above another has a smaller or equal number.`,
      tone: "info",
    };
  }
  return {
    ...settled,
    message:
      settled.phase === "complete"
        ? `${next.message} ${settled.message}`
        : `${next.message} ${settled.message}`,
    tone: "good",
  };
}

export function selectBerth(state: HarborState, index: number): HarborState {
  if (state.phase === "complete") return state;
  if (index < 0 || index >= state.heap.length) return state;
  if (state.selected === null) {
    const item = state.heap[index];
    return {
      ...state,
      selected: index,
      focus: index,
      message: `${item.name} is selected in berth ${index}, priority ${item.priority}. Choose the boat above it or one below it to swap.`,
      tone: "info",
    };
  }
  if (state.selected === index) {
    return {
      ...state,
      selected: index,
      focus: index,
      message: `${state.heap[index].name} is still selected. Choose the boat above it or one below it to swap.`,
      tone: "info",
    };
  }
  return trySwap(state, state.selected, index);
}

export function moveFocus(state: HarborState, dir: FocusDir): HarborState {
  if (state.heap.length === 0) return { ...state, focus: 0 };
  const current = Math.max(0, Math.min(state.focus, state.heap.length - 1));
  let next = current;
  if (dir === "up") {
    if (current > 0) next = parentIndex(current);
  } else if (dir === "down") {
    const left = leftIndex(current);
    const right = rightIndex(current);
    if (left < state.heap.length) next = left;
    else if (right < state.heap.length) next = right;
  } else if (dir === "left") {
    next = Math.max(0, current - 1);
  } else {
    next = Math.min(state.heap.length - 1, current + 1);
  }
  return { ...state, focus: next };
}

export function confirmFocus(state: HarborState): HarborState {
  if (state.phase === "place" && state.waiting) return placeWaiting(state);
  if (state.heap.length === 0) return state;
  return selectBerth(state, state.focus);
}

export function nextRound(state: HarborState): HarborState {
  if (state.roundIndex >= ROUNDS.length - 1) return startRound(0);
  return startRound(state.roundIndex + 1);
}

export const HEAP_HARBOR_SAVE_KEY = "dsa-studio:heap-harbor:round:v1";

export type HarborStorageLike = Pick<Storage, "getItem" | "setItem">;

function isValidBoat(value: unknown): value is Boat {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.priority === "number" &&
    Number.isFinite(candidate.priority) &&
    typeof candidate.cargo === "string"
  );
}

function isValidAction(value: unknown): value is RoundAction {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.type === "dispatch") return true;
  return candidate.type === "insert" && isValidBoat(candidate.boat);
}

export function loadSavedHarborState(storage?: HarborStorageLike | null): HarborState | null {
  try {
    const store = storage ?? (typeof window === "undefined" ? null : window.localStorage);
    const raw = store?.getItem(HEAP_HARBOR_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HarborState> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (
      typeof parsed.roundIndex !== "number" ||
      !Number.isInteger(parsed.roundIndex) ||
      parsed.roundIndex < 0 ||
      parsed.roundIndex >= ROUNDS.length
    ) {
      return null;
    }
    if (!Array.isArray(parsed.heap) || !parsed.heap.every(isValidBoat)) return null;
    if (parsed.waiting !== null && !isValidBoat(parsed.waiting)) return null;
    if (!Array.isArray(parsed.remaining) || !parsed.remaining.every(isValidAction)) return null;
    if (!Array.isArray(parsed.dispatched) || !parsed.dispatched.every(isValidBoat)) return null;
    if (!["place", "restore", "dispatch", "complete"].includes(String(parsed.phase))) return null;

    return {
      roundIndex: parsed.roundIndex,
      heap: cloneBoats(parsed.heap),
      waiting: parsed.waiting ? { ...parsed.waiting } : null,
      remaining: parsed.remaining.map((a) =>
        a.type === "insert" ? { type: "insert", boat: { ...a.boat } } : { type: "dispatch" },
      ),
      dispatched: cloneBoats(parsed.dispatched),
      phase: parsed.phase as Phase,
      selected: typeof parsed.selected === "number" ? parsed.selected : null,
      focus: typeof parsed.focus === "number" ? parsed.focus : 0,
      message:
        typeof parsed.message === "string"
          ? parsed.message
          : introMessage(ROUNDS[parsed.roundIndex]),
      tone: parsed.tone === "good" || parsed.tone === "warn" ? parsed.tone : "info",
      legalSwaps: typeof parsed.legalSwaps === "number" ? parsed.legalSwaps : 0,
      illegalMoves: typeof parsed.illegalMoves === "number" ? parsed.illegalMoves : 0,
    };
  } catch {
    return null;
  }
}

export function saveHarborState(state: HarborState, storage?: HarborStorageLike | null): boolean {
  try {
    const store = storage ?? (typeof window === "undefined" ? null : window.localStorage);
    if (!store) return false;
    store.setItem(HEAP_HARBOR_SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
