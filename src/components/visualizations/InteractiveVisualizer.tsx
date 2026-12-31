import { StepSummary } from "@/components/visualizations/StepSummary";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Box,
  ChevronDown,
  Clock3,
  Layers2,
  Link2,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useStepPlayer } from "@/hooks/use-step-player";
import { DEFAULT_SCENE_CAMERA } from "@/lib/visualizations/camera";
import { getVisualizationScenarios } from "@/lib/visualizations/scenarios";
import {
  clearResumableLesson,
  readResumableLesson,
  saveResumableLesson,
} from "@/lib/visualizations/lesson-resume";
import { createStepLink } from "@/lib/visualizations/share-link";
import { ARRAY_OPERATIONS_ID } from "@/lib/visualizations/array-operations";
import { BinarySearchScene } from "./BinarySearchScene";
import { DijkstraVisualization } from "./DijkstraVisualization";
import { MergeSortScene } from "./MergeSortScene";
import { ArrayOperationControls } from "./ArrayOperationControls";
import { GraphVisualization } from "./GraphVisualization";
import { ImmersivePlayback } from "./ImmersivePlayback";
import { FullscreenButton, LessonPresentation } from "./LessonPresentation";
import { LessonGuide } from "./LessonGuide";
import { SortingVisualization } from "./SortingVisualization";
import { SpatialTimeline } from "./SpatialTimeline";
import { SpatialVisualization } from "./SpatialVisualization";
import { TraceDetails, TraceStage } from "./TraceVisualization";
import { VisualizationControls } from "./VisualizationControls";
import type {
  GraphInput,
  GraphStep,
  SortingInput,
  SortingStep,
  TraceInput,
  TraceStep,
  VisualizationDefinition,
} from "@/lib/visualizations/types";

const subscribeToHydration = () => () => {};
const clientIsReady = () => true;
const serverIsReady = () => false;

export function InteractiveVisualizer(props: {
  definition: VisualizationDefinition;
  className?: string;
  initialStep?: number;
  inDialog?: boolean;
  sharedTrace?: string | null;
  persistResume?: boolean;
}) {
  return (
    <VisualizationPlayer
      key={JSON.stringify([
        props.definition.id,
        props.initialStep,
        props.sharedTrace ?? undefined,
        props.sharedTrace === null,
      ])}
      {...props}
    />
  );
}

function VisualizationPlayer({
  definition,
  className = "",
  initialStep,
  inDialog = false,
  sharedTrace,
  persistResume = false,
}: {
  definition: VisualizationDefinition;
  className?: string;
  initialStep?: number;
  inDialog?: boolean;
  sharedTrace?: string | null;
  persistResume?: boolean;
}) {
  const ready = useSyncExternalStore(subscribeToHydration, clientIsReady, serverIsReady);
  const [restoredTrace] = useState(() =>
    typeof sharedTrace === "string" ? definition.parseInput(sharedTrace) : null,
  );
  const invalidSharedLink = sharedTrace !== undefined && !restoredTrace?.ok;
  const initialText =
    restoredTrace?.ok && typeof sharedTrace === "string"
      ? sharedTrace
      : definition.defaultValueText;
  const [input, setInput] = useState<GraphInput | SortingInput | TraceInput>(
    restoredTrace?.ok ? restoredTrace.input : definition.defaultInput,
  );
  const [raw, setRaw] = useState(initialText);
  const [appliedText, setAppliedText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<"2D" | "3D" | "3D + time">("2D");
  const [camera, setCamera] = useState(DEFAULT_SCENE_CAMERA);
  const [customOpen, setCustomOpen] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState("");
  const inputId = useId();
  const timelineNavRef = useRef<HTMLElement>(null);
  const activeStepRef = useRef<HTMLButtonElement>(null);
  const hasArrayOperations = definition.id === ARRAY_OPERATIONS_ID;
  const scenarios = getVisualizationScenarios(definition);
  const activeScenario = scenarios.find(
    ([, text, lookFor]) => text === appliedText && Boolean(lookFor),
  );
  const scenarioNoteId = inputId + "-scenario-note";

  const steps = useMemo(() => {
    if (definition.kind === "graph") {
      return definition.generateSteps(input as GraphInput) as GraphStep[];
    }
    if (definition.kind === "trace") {
      return definition.generateSteps(input as TraceInput);
    }
    return definition.generateSteps(input as SortingInput) as SortingStep[];
  }, [definition, input]);

  const player = useStepPlayer(steps.length, speed, invalidSharedLink ? 0 : (initialStep ?? 1) - 1);
  const isDefaultInput = input === definition.defaultInput;
  const resumeStateRef = useRef({
    index: player.index,
    isDefault: isDefaultInput,
    lessonId: definition.id,
  });

  useEffect(() => {
    const prev = resumeStateRef.current;
    resumeStateRef.current = {
      index: player.index,
      isDefault: isDefaultInput,
      lessonId: definition.id,
    };

    if (!persistResume || prev.lessonId !== definition.id || !isDefaultInput) {
      return;
    }

    if (player.index > 0 && (player.index !== prev.index || !prev.isDefault)) {
      saveResumableLesson(definition.id, player.index + 1);
    } else if (player.index === 0 && prev.index > 0 && prev.isDefault) {
      if (readResumableLesson()?.definition.id === definition.id) {
        clearResumableLesson();
      }
    }
  }, [persistResume, definition.id, isDefaultInput, player.index]);
  const step = steps[Math.min(player.index, steps.length - 1)];
  const trace = definition.kind === "trace" ? (step as TraceStep) : undefined;
  const traceSteps = definition.kind === "trace" ? (steps as TraceStep[]) : [];
  const distanceScale = useMemo(() => {
    if (definition.kind !== "trace") return 1;
    return (steps as TraceStep[]).reduce(
      (scale, entry) =>
        entry.dijkstra
          ? Math.max(
              scale,
              ...Object.values(entry.dijkstra.distances).map((distance) => distance ?? 0),
            )
          : scale,
      1,
    );
  }, [definition.kind, steps]);
  const searchStep = definition.kind === "search" ? (step as SortingStep) : undefined;
  const showingSpatial = view !== "2D";
  const detail =
    trace ??
    (searchStep?.lesson && searchStep.search
      ? {
          ...searchStep.lesson,
          message: searchStep.message,
          lanes: [],
          facts: [
            { label: "Target", value: searchStep.search.target },
            { label: "Comparisons", value: searchStep.lesson.comparisons },
            {
              label: "Candidates",
              value: Math.max(0, searchStep.search.right - searchStep.search.left + 1),
            },
          ],
        }
      : undefined);
  const titles = trace
    ? traceSteps.map(({ title }) => title)
    : searchStep
      ? (steps as SortingStep[]).map((item) => item.lesson?.title ?? item.message)
      : [];

  useEffect(() => {
    const container = timelineNavRef.current;
    const activeItem = activeStepRef.current;
    if (!container || !activeItem) return;

    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    if (maxScrollLeft <= 0) return;

    const containerRect = container.getBoundingClientRect();
    const itemRect = activeItem.getBoundingClientRect();
    const viewportLeft = containerRect.left + container.clientLeft;
    const viewportRight = viewportLeft + container.clientWidth;

    if (itemRect.left >= viewportLeft && itemRect.right <= viewportRight) return;

    const itemLeftOffset = container.scrollLeft + (itemRect.left - viewportLeft);
    const targetLeft =
      itemRect.width >= container.clientWidth
        ? itemLeftOffset
        : itemLeftOffset - (container.clientWidth - itemRect.width) / 2;
    const clampedLeft = Math.max(0, Math.min(maxScrollLeft, targetLeft));

    const behavior: ScrollBehavior = player.reducedMotion ? "auto" : "smooth";

    if (typeof container.scrollTo === "function") {
      container.scrollTo({ left: clampedLeft, behavior });
    } else {
      container.scrollLeft = clampedLeft;
    }
  }, [player.index, player.reducedMotion, titles.length]);
  const chartScale = Math.max(
    1,
    ...traceSteps.flatMap((entry) => entry.chart?.map(({ value }) => value) ?? []),
  );

  const applyInput = (text: string) => {
    const result = definition.parseInput(text);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    player.reset();
    setInput(result.input);
    setRaw(text);
    setAppliedText(text);
    setCustomOpen(false);
  };

  const restoreDefault = () => {
    player.reset();
    setInput(definition.defaultInput);
    setRaw(definition.defaultValueText);
    setAppliedText(definition.defaultValueText);
    setError(null);
  };

  async function copyStepLink() {
    const url = createStepLink(
      window.location.href,
      player.index + 1,
      input === definition.defaultInput ? undefined : appliedText,
    );
    if (url === null) {
      setLinkFeedback("This input is too long to share in a link. Try a shorter input.");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setLinkFeedback("Step " + (player.index + 1) + " link copied.");
    } catch {
      setLinkFeedback("Copy this link: " + url);
    }
  }

  const controls = (
    <fieldset disabled={!ready} className="min-w-0 border-0 p-0">
      <VisualizationControls
        index={player.index}
        total={steps.length}
        playing={player.playing}
        reducedMotion={player.reducedMotion}
        speed={speed}
        atStart={player.atStart}
        atEnd={player.atEnd}
        onToggle={player.toggle}
        onNext={player.next}
        onPrev={player.prev}
        onReset={player.reset}
        onSeek={player.seek}
        onSpeedChange={setSpeed}
      />
    </fieldset>
  );

  const dijkstra = trace?.dijkstra;
  const stage = dijkstra ? (
    <DijkstraVisualization
      key={appliedText}
      frame={dijkstra}
      renderSpatial={
        showingSpatial
          ? (route) => (
              <SpatialVisualization
                scene={{
                  kind: "graph",
                  input: {
                    start: dijkstra.graph.source,
                    edges: dijkstra.graph.edges.map(([from, to]) => [from, to]),
                  },
                  step: {
                    current: dijkstra.selected ?? null,
                    visited: [...dijkstra.settled],
                    frontier: dijkstra.graph.vertices.filter(
                      (node) =>
                        dijkstra.distances[node] != null && !dijkstra.settled.includes(node),
                    ),
                    order: [...dijkstra.settled],
                    activeEdge: dijkstra.edge ? [dijkstra.edge.from, dijkstra.edge.to] : null,
                    frontierLabel: "Queue",
                    message: step.message,
                  },
                  weighted: { frame: dijkstra, route, scale: distanceScale },
                }}
                camera={camera}
                setCamera={setCamera}
              />
            )
          : undefined
      }
    />
  ) : trace ? (
    showingSpatial ? (
      <SpatialVisualization
        key={appliedText}
        scene={{ kind: "trace", step: trace, scale: chartScale }}
        camera={camera}
        setCamera={setCamera}
      />
    ) : (
      <TraceStage step={trace} scale={chartScale} />
    )
  ) : definition.kind === "graph" ? (
    <GraphVisualization
      input={input as GraphInput}
      step={step as GraphStep}
      spatial={
        showingSpatial && (
          <SpatialVisualization
            key={appliedText}
            scene={{ kind: "graph", input: input as GraphInput, step: step as GraphStep }}
            camera={camera}
            setCamera={setCamera}
          />
        )
      }
    />
  ) : (
    <SortingVisualization
      step={step as SortingStep}
      sequence={steps as SortingStep[]}
      index={player.index}
      speed={speed}
      alternateStage={
        definition.id === "binary-search" ? (
          <BinarySearchScene
            key={appliedText}
            step={step as SortingStep}
            previous={(steps as SortingStep[])[player.index - 1]}
          />
        ) : definition.id === "merge-sort" ? (
          <MergeSortScene steps={steps as SortingStep[]} index={player.index} />
        ) : undefined
      }
      spatial={
        showingSpatial && (
          <SpatialVisualization
            key={appliedText}
            scene={{ kind: "array", step: step as SortingStep }}
            camera={camera}
            setCamera={setCamera}
          />
        )
      }
    />
  );

  return (
    <LessonPresentation label={definition.name}>
      {(presentation) => (
        <div
          role="region"
          aria-label={definition.name + " player"}
          aria-busy={!ready}
          aria-keyshortcuts="ArrowLeft ArrowRight"
          tabIndex={0}
          className={
            "space-y-3.5 rounded-xl pb-[env(safe-area-inset-bottom)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
            className
          }
          onKeyDown={(event) => {
            if (
              event.target !== event.currentTarget ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey
            )
              return;
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              if (event.key === "ArrowLeft") player.prev();
              else player.next();
            }
          }}
        >
          <StepSummary step={step} index={player.index} total={steps.length} name={definition.name} />
          <div className="lesson-inline-only space-y-3.5">
            {invalidSharedLink && (
              <p role="alert" className="text-sm text-muted-foreground">
                This shared input is invalid. The default example has been loaded.
              </p>
            )}
            {hasArrayOperations && (
              <ArrayOperationControls
                defaultText={definition.defaultValueText}
                initialTrace={restoredTrace?.ok ? initialText : undefined}
                atEnd={player.atEnd}
                hasRun={input !== definition.defaultInput}
                onRun={(input, text) => {
                  player.reset();
                  setInput(input);
                  setAppliedText(text);
                }}
                onRestore={restoreDefault}
              />
            )}
            {scenarios.length > 0 && (
              <div className="space-y-1.5">
                <div
                  role="group"
                  aria-label="Input scenarios"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <span className="mr-1 text-xs font-semibold text-muted-foreground">
                    Try a case
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={appliedText === definition.defaultValueText ? "secondary" : "outline"}
                    aria-pressed={appliedText === definition.defaultValueText}
                    onClick={restoreDefault}
                  >
                    Default
                  </Button>
                  {scenarios.map(([label, text, lookFor]) => (
                    <Button
                      key={label}
                      type="button"
                      size="sm"
                      variant={appliedText === text ? "secondary" : "outline"}
                      aria-pressed={appliedText === text}
                      aria-describedby={
                        appliedText === text && lookFor ? scenarioNoteId : undefined
                      }
                      title={lookFor || undefined}
                      onClick={() => applyInput(text)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                {activeScenario?.[2] && (
                  <p id={scenarioNoteId} className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">Look for: </span>
                    {activeScenario[2]}
                  </p>
                )}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <FullscreenButton presentation={presentation} disabled={!ready} />
                <div
                  role="group"
                  aria-label="Visualization view"
                  className="inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-surface-muted p-0.5"
                >
                  {(
                    [
                      { label: "2D", Icon: Layers2 },
                      { label: "3D", Icon: Box },
                      { label: "3D + time", Icon: Clock3 },
                    ] as const
                  ).map(({ label, Icon }) => (
                    <Button
                      key={label}
                      type="button"
                      size="sm"
                      variant="ghost"
                      className={
                        "h-8 gap-1.5 rounded-md px-2.5 " +
                        (label === view
                          ? "bg-card text-primary shadow-xs hover:bg-card"
                          : "text-muted-foreground")
                      }
                      aria-pressed={label === view}
                      onClick={() => setView(label)}
                    >
                      <Icon aria-hidden="true" className="size-3.5" />
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          {presentation.fullscreen && (
            <>
              <FullscreenButton presentation={presentation} />
              <ImmersivePlayback
                player={player}
                total={steps.length}
                speed={speed}
                onSpeedChange={setSpeed}
              >
                <div className="lesson-immersive-view" role="group" aria-label="Visualization view">
                  {(
                    [
                      { label: "2D", Icon: Layers2 },
                      { label: "3D", Icon: Box },
                      { label: "3D + time", Icon: Clock3 },
                    ] as const
                  ).map(({ label, Icon }) => (
                    <Button
                      key={label}
                      type="button"
                      size="icon"
                      variant="ghost"
                      title={label}
                      aria-label={label}
                      aria-pressed={label === view}
                      onClick={() => setView(label)}
                    >
                      <Icon aria-hidden="true" />
                    </Button>
                  ))}
                </div>
              </ImmersivePlayback>
            </>
          )}
          <div className="lesson-stage-layout @container">
            {detail ? (
              <>
                <div className="grid min-w-0 gap-3 @min-[48rem]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] @min-[48rem]:grid-rows-[auto_1fr]">
                  <div className="lesson-visual-slot min-w-0 @min-[48rem]:col-start-1">{stage}</div>
                  <div
                    className={`lesson-inline-only self-start sticky ${inDialog ? "top-0" : "top-14"} z-20 min-w-0 @min-[48rem]:static @min-[48rem]:col-start-1`}
                  >
                    {!presentation.fullscreen && controls}
                  </div>
                  <div className="lesson-inline-only min-w-0 @min-[48rem]:col-start-2 @min-[48rem]:row-start-1 @min-[48rem]:row-span-2">
                    <TraceDetails
                      step={detail}
                      code={definition.theory.pseudocode}
                      index={player.index}
                      total={steps.length}
                    />
                  </div>
                </div>
                <nav
                  ref={timelineNavRef}
                  aria-label="Walkthrough steps"
                  className="lesson-inline-only mt-3 flex gap-2 overflow-x-auto rounded-xl border border-border/70 bg-card p-2"
                >
                  {titles.map((title, index) => (
                    <Button
                      key={index}
                      ref={index === player.index ? activeStepRef : undefined}
                      type="button"
                      size="sm"
                      variant={index === player.index ? "default" : "outline"}
                      aria-current={index === player.index ? "step" : undefined}
                      className="shrink-0"
                      onClick={() => player.seek(index)}
                    >
                      <span className="tabular-nums">{index + 1}.</span> {title}
                    </Button>
                  ))}
                </nav>
              </>
            ) : (
              <div className="space-y-3">
                <div className="lesson-visual-slot">{stage}</div>
                {!presentation.fullscreen && controls}
                <p
                  className="lesson-inline-only rounded-lg border border-border/80 bg-surface-muted/80 px-3.5 py-2.5 text-sm text-foreground"
                >
                  <span className="mr-1.5 font-semibold text-primary">
                    Step {player.index + 1}:
                  </span>
                  {step.message}
                </p>
              </div>
            )}
          </div>

          <div className="lesson-inline-only space-y-3.5">
            <LessonGuide
              key={JSON.stringify([appliedText, player.index])}
              lessonId={definition.id}
              step={step}
              onPause={() => player.seek(player.index)}
            />

            {view === "3D + time" && (
              <SpatialTimeline
                key={appliedText}
                index={player.index}
                steps={steps}
                onSeek={player.seek}
              />
            )}

            {initialStep !== undefined && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={copyStepLink}>
                  <Link2 aria-hidden="true" />
                  {input === definition.defaultInput ? "Copy step link" : "Copy custom step link"}
                </Button>
                <span role="status" className="break-all text-xs text-muted-foreground">
                  {linkFeedback}
                </span>
              </div>
            )}

            {/* Custom Input Accordion */}
            {!hasArrayOperations && (
              <Collapsible
                open={customOpen}
                onOpenChange={setCustomOpen}
                className="rounded-lg border border-border/70 bg-surface/80 p-3"
              >
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full justify-between text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <span className="flex items-center gap-1.5">
                      <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
                      Custom input
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-4 w-4 transition-transform ${customOpen ? "rotate-180" : ""}`}
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-3">
                  <div className="space-y-2">
                    <label htmlFor={inputId} className="text-xs font-medium text-foreground">
                      {definition.inputHint}
                    </label>
                    <Textarea
                      id={inputId}
                      value={raw}
                      onChange={(e) => {
                        setRaw(e.target.value);
                        if (error) setError(null);
                      }}
                      rows={3}
                      className="font-mono text-xs bg-surface border-border text-foreground"
                      aria-invalid={!!error}
                      aria-describedby={error ? `${inputId}-error` : undefined}
                    />
                    {error && (
                      <p
                        id={`${inputId}-error`}
                        role="alert"
                        className="text-xs font-medium text-destructive"
                      >
                        {error}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button type="button" size="sm" onClick={() => applyInput(raw)}>
                        Apply input
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={restoreDefault}>
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Restore default
                      </Button>
                    </div>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>
        </div>
      )}
    </LessonPresentation>
  );
}
