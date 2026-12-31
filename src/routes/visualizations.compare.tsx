import { StepSummary } from "@/components/visualizations/StepSummary";
import { Box } from "lucide-react";
import { DEFAULT_SCENE_CAMERA } from "@/lib/visualizations/camera";
import { useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { comparisonLink, readComparison } from "@/lib/visualizations/comparison-link";
import { ArrowLeft, Share2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FullscreenButton,
  LessonPresentation,
} from "@/components/visualizations/LessonPresentation";
import { SpatialVisualization } from "@/components/visualizations/SpatialVisualization";
import { ImmersivePlayback } from "@/components/visualizations/ImmersivePlayback";
import { SortingVisualization } from "@/components/visualizations/SortingVisualization";
import { VisualizationControls } from "@/components/visualizations/VisualizationControls";
import { useStepPlayer } from "@/hooks/use-step-player";
import { VISUALIZATIONS } from "@/lib/visualizations/registry";
import {
  DEFAULT_SORTING_INPUT,
  formatSortingInput,
  parseSortingInput,
} from "@/lib/visualizations/sorting";
import type { SortingInput, SortingVisualizationDefinition } from "@/lib/visualizations/types";

export const Route = createFileRoute("/visualizations/compare")({
  // Keep distinct malformed values as reset keys. readComparison validates the payload.
  validateSearch: (search): { compare?: unknown } => ({ compare: search.compare }),
  head: () => ({
    meta: [
      { title: "Compare Sorting | DSA Studio" },
      {
        name: "description",
        content: "Compare the work of two sorting lessons on the same array.",
      },
    ],
  }),
  component: SortingComparisonPage,
});

const lessons = VISUALIZATIONS.filter(
  (definition): definition is SortingVisualizationDefinition => definition.kind === "sorting",
);

function SortingComparisonPage() {
  const { compare } = Route.useSearch();
  return <Comparison key={JSON.stringify(compare)} shared={readComparison(compare)} />;
}

function Comparison({ shared }: { shared: ReturnType<typeof readComparison> }) {
  const hydrated = useHydrated();
  const [left, setLeft] = useState(shared?.left ?? lessons[0]);
  const [right, setRight] = useState(shared?.right ?? lessons[1]);
  const initial = shared?.input ?? DEFAULT_SORTING_INPUT;
  const [raw, setRaw] = useState(() => formatSortingInput(initial));
  const [applied, setApplied] = useState({ input: initial, run: 0 });
  const [error, setError] = useState("");

  function applyArray(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseSortingInput(raw);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError("");
    setRaw(formatSortingInput(result.input));
    setApplied(({ run }) => ({ input: result.input, run: run + 1 }));
  }

  return (
    <AppShell title="Compare sorting">
      <div className="mx-auto w-full max-w-7xl space-y-4 pb-8">
        <header className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
          <Button asChild size="sm" variant="ghost" className="mb-2">
            <Link to="/visualizations">
              <ArrowLeft aria-hidden="true" /> Visualization Lab
            </Link>
          </Button>
          <h2 className="text-2xl font-bold tracking-tight">Compare sorting algorithms</h2>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
            Comparisons count checks between values. Array writes count whenever an algorithm stores
            a value in an array. Each player shows the work it has done up to its current step.
          </p>
        </header>

        {shared === null && (
          <p role="alert" className="text-sm text-destructive">
            This comparison link is invalid. Showing the default algorithms and array.{" "}
            <Link to="/visualizations/compare" search={{}} replace className="underline">
              Clear invalid link
            </Link>
          </p>
        )}
        <form onSubmit={applyArray}>
          <fieldset
            disabled={!hydrated}
            className="min-w-0 space-y-4 rounded-xl border border-border/70 bg-card p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium">
                Left algorithm
                <select
                  value={left.id}
                  className="min-w-0 rounded-md border border-input bg-background px-3 py-2"
                  onChange={(event) => {
                    const lesson = lessons.find(({ id }) => id === event.target.value);
                    if (lesson) setLeft(lesson);
                  }}
                >
                  {lessons.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Right algorithm
                <select
                  value={right.id}
                  className="min-w-0 rounded-md border border-input bg-background px-3 py-2"
                  onChange={(event) => {
                    const lesson = lessons.find(({ id }) => id === event.target.value);
                    if (lesson) setRight(lesson);
                  }}
                >
                  {lessons.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="grid gap-1.5 text-sm font-medium">
                Shared array
                <Input
                  value={raw}
                  onChange={(event) => setRaw(event.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={
                    error ? "comparison-input-hint comparison-input-error" : "comparison-input-hint"
                  }
                />
              </label>
              <Button type="submit">Apply to both</Button>
            </div>
            <p id="comparison-input-hint" className="text-xs text-muted-foreground">
              Enter 2 to 20 whole numbers between −999 and 999.
            </p>
            {error && (
              <p id="comparison-input-error" role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <p role="status" className="break-words text-sm text-muted-foreground">
              Current array [{formatSortingInput(applied.input)}]
            </p>
            <ShareComparison
              key={left.id + ":" + right.id + ":" + applied.run}
              left={left.id}
              right={right.id}
              input={applied.input}
            />
          </fieldset>
        </form>

        <LessonPresentation label="Compare sorting">
          {(presentation) => (
            <div className="space-y-3">
              <div className="lesson-presentation-toolbar flex justify-end">
                <FullscreenButton presentation={presentation} disabled={!hydrated} />
              </div>
              <div className="lesson-comparison-stage grid gap-4 lg:grid-cols-2">
                <SortingPanel
                  key={"left-" + left.id + "-" + applied.run}
                  side="Left"
                  lesson={left}
                  input={applied.input}
                  interactive={hydrated}
                  fullscreen={presentation.fullscreen}
                />
                <SortingPanel
                  key={"right-" + right.id + "-" + applied.run}
                  side="Right"
                  lesson={right}
                  input={applied.input}
                  interactive={hydrated}
                  fullscreen={presentation.fullscreen}
                />
              </div>
            </div>
          )}
        </LessonPresentation>
      </div>
    </AppShell>
  );
}

function SortingPanel({
  side,
  lesson,
  input,
  interactive,
  fullscreen,
}: {
  side: "Left" | "Right";
  lesson: SortingVisualizationDefinition;
  input: SortingInput;
  interactive: boolean;
  fullscreen: boolean;
}) {
  const steps = useMemo(() => lesson.generateSteps(input), [lesson, input]);
  const [speed, setSpeed] = useState(1);
  const [spatial, setSpatial] = useState(false);
  const [camera, setCamera] = useState(DEFAULT_SCENE_CAMERA);
  const player = useStepPlayer(steps.length, speed);
  const step = steps[player.index];
  return (
    <section
      aria-label={side + " sorting player"}
      className="lesson-compare-panel min-w-0 space-y-3 rounded-xl border border-border/70 bg-card p-4"
    >
      <StepSummary
        step={step}
        index={player.index}
        total={steps.length}
        name={side + " " + lesson.name}
      />
      <div className="lesson-inline-only flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{lesson.name}</h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-pressed={spatial}
          disabled={!interactive}
          onClick={() => setSpatial(!spatial)}
        >
          3D view
        </Button>
      </div>
      <fieldset disabled={!interactive} className="lesson-inline-only min-w-0">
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
      {fullscreen && (
        <ImmersivePlayback
          player={player}
          total={steps.length}
          speed={speed}
          onSpeedChange={setSpeed}
        >
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="3D view"
            title="3D view"
            aria-pressed={spatial}
            onClick={() => setSpatial(!spatial)}
          >
            <Box aria-hidden="true" />
          </Button>
        </ImmersivePlayback>
      )}
      <div className="lesson-visual-slot">
        <SortingVisualization
          step={step}
          sequence={steps}
          index={player.index}
          speed={speed}
          spatial={
            spatial && (
              <SpatialVisualization
                scene={{ kind: "array", step }}
                camera={camera}
                setCamera={setCamera}
              />
            )
          }
        />
      </div>
    </section>
  );
}

function ShareComparison({
  left,
  right,
  input,
}: {
  left: string;
  right: string;
  input: SortingInput;
}) {
  const [result, setResult] = useState<string | null>(null);

  async function share() {
    const url = comparisonLink(window.location.href, left, right, input);
    try {
      await navigator.clipboard.writeText(url);
      setResult("copied");
    } catch {
      setResult(url);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" onClick={share}>
        <Share2 aria-hidden="true" /> Share comparison
      </Button>
      {result === "copied" ? (
        <span role="status">Comparison link copied.</span>
      ) : result ? (
        <label className="grow text-sm">
          Copy this comparison link
          <Input readOnly value={result} onFocus={(event) => event.target.select()} />
        </label>
      ) : null}
    </div>
  );
}
