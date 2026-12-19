import {
  Box as SpatialBox,
  Hand as MoveHand,
  Layers2 as FlatLayers,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpFromLine,
  Box,
  Circle,
  Cylinder,
  FolderOpen,
  GitBranch,
  Layers3,
  Link2,
  Plus,
  Pyramid,
  Redo2,
  RotateCcw,
  Save,
  Square,
  Triangle,
  Type,
  Undo2,
  Brackets,
  Trash2,
  Waypoints,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DEFAULT_SCENE_CAMERA, ORBIT_LIMITS, orbitCamera } from "@/lib/visualizations/camera";
import {
  clampPosition,
  emptyScene,
  exampleScene,
  isSolid,
  makeConnection,
  makeObject,
  MAX_CONNECTIONS,
  MAX_OBJECTS,
  objectGroups,
  objectNames,
  sceneSchema,
  type CustomScene,
  type ObjectKind,
  type SceneConnection,
  type SceneObject,
} from "@/lib/visualizations/custom-scene";
import {
  deleteSavedScene,
  keepSceneDraft,
  MAX_SCENE_FILE_SIZE,
  readSceneDraft,
  readSceneLibrary,
  saveScene,
} from "@/lib/visualizations/custom-scene-storage";
import { CustomSceneCanvas } from "./CustomSceneCanvas";
import { FullscreenButton, LessonPresentation } from "./LessonPresentation";
import { SceneInspector } from "./SceneInspector";

const icons = {
  rectangle: Square,
  circle: Circle,
  triangle: Triangle,
  text: Type,
  box: Box,
  sphere: Circle,
  cylinder: Cylinder,
  pyramid: Pyramid,
  node: GitBranch,
  array: Brackets,
  stack: Layers3,
  queue: Waypoints,
};
const historyLimit = 60;

type History = { scene: CustomScene; past: CustomScene[]; next: CustomScene[] };

function newHistory(scene: CustomScene): History {
  return { scene, past: [], next: [] };
}

export function CustomSceneEditor() {
  const [history, setHistory] = useState(() => newHistory(readSceneDraft()));
  const [library, setLibrary] = useState(readSceneLibrary);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [spatial, setSpatial] = useState(history.scene.view.spatial);
  const [cinematic, setCinematic] = useState(true);
  const [moveSpatial, setMoveSpatial] = useState(false);
  const [camera, setCamera] = useState(history.scene.view.camera);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const importInput = useRef<HTMLInputElement>(null);
  const libraryTrigger = useRef<HTMLButtonElement>(null);
  const instructions = useId();
  const { scene, past, next } = history;
  const saved = library.find(({ id }) => id === scene.id);
  const object = scene.objects.find(({ id }) => id === selected);
  const connection = scene.connections.find(({ id }) => id === selected);
  const hasContent = scene.objects.length > 0 || scene.name !== "Untitled scene";
  const isSaved =
    saved && JSON.stringify(saved) === JSON.stringify({ ...scene, view: { spatial, camera } });
  const dirty = !isSaved && (saved || hasContent);

  useEffect(
    () => keepSceneDraft({ ...scene, view: { spatial, camera } }),
    [scene, spatial, camera],
  );
  useEffect(() => {
    const refresh = () => setLibrary(readSceneLibrary());
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  function edit(update: (scene: CustomScene) => CustomScene, record = true) {
    setError("");
    setNotice("");
    setHistory((previous) => ({
      scene: update(previous.scene),
      past: record ? [...previous.past.slice(1 - historyLimit), previous.scene] : previous.past,
      next: [],
    }));
  }

  function restore(direction: "undo" | "redo") {
    setNotice("");
    setError("");
    setHistory((previous) => {
      const point = direction === "undo" ? previous.past.at(-1) : previous.next[0];
      if (!point) return previous;
      return direction === "undo"
        ? {
            scene: point,
            past: previous.past.slice(0, -1),
            next: [previous.scene, ...previous.next],
          }
        : { scene: point, past: [...previous.past, previous.scene], next: previous.next.slice(1) };
    });
  }

  function openScene(nextScene: CustomScene) {
    if (dirty && !window.confirm("Leave the current scene without saving its changes?"))
      return false;
    setHistory(newHistory(nextScene));
    setSelected(null);
    setCamera(nextScene.view.camera);
    setSpatial(nextScene.view.spatial);
    setError("");
    setNotice("");
    setLibraryOpen(false);
    return true;
  }

  function addObject(kind: ObjectKind) {
    if (scene.objects.length >= MAX_OBJECTS) return;
    const entry = makeObject(kind, scene.objects.length);
    edit((previous) => ({ ...previous, objects: [...previous.objects, entry] }));
    setSelected(entry.id);
    if (isSolid(kind)) setSpatial(true);
  }

  function addConnection() {
    if (scene.objects.length < 2 || scene.connections.length >= MAX_CONNECTIONS) return;
    const from = object ?? scene.objects.at(-2)!;
    const to = [...scene.objects].reverse().find(({ id }) => id !== from.id)!;
    const entry = makeConnection(from.id, to.id);
    edit((previous) => ({ ...previous, connections: [...previous.connections, entry] }));
    setSelected(entry.id);
  }

  function updateObject(id: string, patch: Partial<SceneObject>, record = true) {
    edit(
      (previous) => ({
        ...previous,
        objects: previous.objects.map((entry) =>
          entry.id === id ? { ...entry, ...patch } : entry,
        ),
      }),
      record,
    );
  }

  function updateConnection(patch: Partial<SceneConnection>) {
    edit((previous) => ({
      ...previous,
      connections: previous.connections.map((entry) =>
        entry.id === selected ? { ...entry, ...patch } : entry,
      ),
    }));
  }

  function duplicateObject() {
    if (!object || scene.objects.length >= MAX_OBJECTS) return;
    const entry = {
      ...object,
      id: crypto.randomUUID(),
      x: clampPosition("x", object.x + 30),
      y: clampPosition("y", object.y - 30),
    };
    edit((previous) => ({ ...previous, objects: [...previous.objects, entry] }));
    setSelected(entry.id);
  }

  function removeLayer() {
    if (!selected) return;
    edit((previous) => ({
      ...previous,
      objects: previous.objects.filter(({ id }) => id !== selected),
      connections: previous.connections.filter(
        ({ id, from, to }) => id !== selected && from !== selected && to !== selected,
      ),
    }));
    setSelected(null);
  }

  function validatedScene() {
    const checked = sceneSchema.safeParse({ ...scene, view: { spatial, camera } });
    if (checked.success) return checked.data;
    setNotice("");
    setError("Give the scene a name before saving or exporting it.");
    return null;
  }

  function save() {
    const checked = validatedScene();
    if (!checked) return;
    try {
      saveScene(checked);
      setHistory((previous) => ({ ...previous, scene: checked }));
      setLibrary(readSceneLibrary());
      setError("");
      setNotice("Scene saved on this device.");
    } catch {
      setNotice("");
      setError("This browser could not save the scene. Export a copy to keep your work.");
    }
  }

  function exportScene() {
    const checked = validatedScene();
    if (!checked) return;
    const file = new Blob([JSON.stringify(checked, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      (checked.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "scene") + ".json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importScene(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      if (file.size > MAX_SCENE_FILE_SIZE) throw new Error("File too large");
      const imported = sceneSchema.parse(JSON.parse(await file.text()));
      if (openScene({ ...imported, id: crypto.randomUUID() }))
        setNotice("Scene imported. Save it to keep a copy on this device.");
    } catch {
      setNotice("");
      setError("Choose a valid scene JSON file exported from DSA Studio.");
    }
  }

  function deleteScene(entry: CustomScene) {
    if (!window.confirm(`Delete the saved scene “${entry.name}”?`)) return;
    try {
      deleteSavedScene(entry.id);
      setLibrary(readSceneLibrary());
      setError("");
      setNotice("Saved scene deleted.");
    } catch {
      setLibraryOpen(false);
      setNotice("");
      setError("This browser could not delete the saved scene.");
    }
  }

  const count = scene.objects.length + scene.connections.length;
  const layerName = (id: string) => {
    const entry = scene.objects.find((candidate) => candidate.id === id);
    return entry ? entry.label || objectNames[entry.kind] : "Layer";
  };

  return (
    <div
      className="space-y-3"
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey)) return;
        const target = event.target;
        if (
          target instanceof HTMLElement &&
          target.closest("input,textarea,select,[contenteditable]")
        )
          return;
        const key = event.key.toLowerCase();
        if (key !== "z" && key !== "y") return;
        event.preventDefault();
        restore(key === "y" || event.shiftKey ? "redo" : "undo");
      }}
    >
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card p-3">
        <label className="min-w-40 flex-1">
          <span className="sr-only">Scene name</span>
          <Input
            value={scene.name}
            maxLength={80}
            placeholder="Scene name"
            className="font-medium"
            onChange={(event) => edit((previous) => ({ ...previous, name: event.target.value }))}
          />
        </label>
        <Button size="sm" onClick={save}>
          <Save /> Save scene
        </Button>
        <Button
          ref={libraryTrigger}
          size="sm"
          variant="outline"
          aria-haspopup="dialog"
          onClick={() => setLibraryOpen(true)}
        >
          <FolderOpen /> Saved scenes
        </Button>
        <Button size="sm" variant="ghost" onClick={() => openScene(emptyScene())}>
          <Plus /> New
        </Button>
        <Button size="sm" variant="ghost" onClick={() => importInput.current?.click()}>
          <ArrowUpFromLine /> Import
        </Button>
        <Button size="sm" variant="ghost" onClick={exportScene}>
          <ArrowDownToLine /> Export
        </Button>
        <input
          type="file"
          hidden
          ref={importInput}
          accept=".json,application/json"
          onChange={(event) => void importScene(event)}
        />
      </div>
      <p
        role={error ? "alert" : "status"}
        className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}
      >
        {error ||
          notice ||
          (isSaved
            ? "Saved on this device"
            : dirty
              ? "Unsaved changes"
              : "Scenes are saved on this device.")}
      </p>

      <div className="grid items-start gap-3 lg:grid-cols-[11rem_minmax(0,1fr)] xl:grid-cols-[11rem_minmax(0,1fr)_15rem]">
        <aside className="order-3 min-w-0 space-y-3 lg:order-none lg:row-span-2 xl:row-span-1">
          <div className="hidden rounded-xl border border-border/70 bg-card p-3 lg:block">
            <h2 className="mb-3 text-sm font-semibold">Add to scene</h2>
            <ScenePalette
              objectCount={scene.objects.length}
              connectionCount={scene.connections.length}
              addObject={addObject}
              addConnection={addConnection}
            />
          </div>
          <section
            aria-label="Layers"
            className="space-y-2 rounded-xl border border-border/70 bg-card p-3"
          >
            <h2 className="flex items-center justify-between text-sm font-semibold">
              Layers <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
            </h2>
            {count === 0 && (
              <p className="text-xs text-muted-foreground">
                Your shapes and connectors appear here.
              </p>
            )}
            <div className="max-h-60 space-y-1 overflow-y-auto">
              {scene.objects.map((entry) => {
                const Icon = icons[entry.kind];
                return (
                  <Button
                    key={entry.id}
                    variant={selected === entry.id ? "secondary" : "ghost"}
                    aria-pressed={selected === entry.id}
                    size="sm"
                    className="w-full justify-start px-2"
                    onClick={() => setSelected(entry.id)}
                  >
                    <Icon style={{ color: entry.color }} />
                    <span className="truncate">{layerName(entry.id)}</span>
                  </Button>
                );
              })}
              {scene.connections.map((entry) => (
                <Button
                  key={entry.id}
                  variant={selected === entry.id ? "secondary" : "ghost"}
                  aria-pressed={selected === entry.id}
                  size="sm"
                  className="w-full justify-start px-2"
                  onClick={() => setSelected(entry.id)}
                >
                  <Link2 style={{ color: entry.color }} />
                  <span className="truncate">
                    {entry.label || `${layerName(entry.from)} → ${layerName(entry.to)}`}
                  </span>
                </Button>
              ))}
            </div>
          </section>
        </aside>

        <div className="min-w-0">
          <LessonPresentation label="Custom scene">
            {(presentation) => (
              <section
                aria-label="Scene preview"
                className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card"
              >
                {presentation.fullscreen && (
                  <>
                    <FullscreenButton presentation={presentation} />
                    <div
                      className="lesson-immersive-dock"
                      role="group"
                      aria-label="Fullscreen scene controls"
                    >
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="2D view"
                        title="2D view"
                        aria-pressed={!spatial}
                        onClick={() => setSpatial(false)}
                      >
                        <FlatLayers aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="3D view"
                        title="3D view"
                        aria-pressed={spatial}
                        onClick={() => setSpatial(true)}
                      >
                        <SpatialBox aria-hidden="true" />
                      </Button>
                      {spatial && (
                        <>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Move shapes"
                            title="Move shapes"
                            aria-pressed={moveSpatial}
                            onClick={() => setMoveSpatial(!moveSpatial)}
                          >
                            <MoveHand aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Cinematic graphics"
                            title="Cinematic graphics"
                            aria-pressed={cinematic}
                            onClick={() => setCinematic(!cinematic)}
                          >
                            <Sparkles aria-hidden="true" />
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Zoom out"
                        title="Zoom out"
                        disabled={camera.zoom <= ORBIT_LIMITS.minZoom}
                        onClick={() =>
                          setCamera({
                            ...camera,
                            zoom: Math.max(ORBIT_LIMITS.minZoom, camera.zoom - 10),
                          })
                        }
                      >
                        <ZoomOut aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Zoom in"
                        title="Zoom in"
                        disabled={camera.zoom >= ORBIT_LIMITS.maxZoom}
                        onClick={() =>
                          setCamera({
                            ...camera,
                            zoom: Math.min(ORBIT_LIMITS.maxZoom, camera.zoom + 10),
                          })
                        }
                      >
                        <ZoomIn aria-hidden="true" />
                      </Button>
                    </div>
                  </>
                )}
                <div className="lesson-inline-only flex flex-wrap items-center justify-between gap-2 border-b border-border/70 p-2.5">
                  {!presentation.fullscreen && (
                    <Dialog open={paletteOpen} onOpenChange={setPaletteOpen}>
                      <DialogTrigger asChild>
                        <Button size="sm" className="lg:hidden">
                          <Plus /> Add layer
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-h-[85dvh] overflow-y-auto">
                        <DialogHeader>
                          <DialogTitle>Add a layer</DialogTitle>
                          <DialogDescription>
                            Choose a shape, data structure or connector.
                          </DialogDescription>
                        </DialogHeader>
                        <ScenePalette
                          objectCount={scene.objects.length}
                          connectionCount={scene.connections.length}
                          addObject={(kind) => {
                            addObject(kind);
                            setPaletteOpen(false);
                          }}
                          addConnection={() => {
                            addConnection();
                            setPaletteOpen(false);
                          }}
                        />
                      </DialogContent>
                    </Dialog>
                  )}
                  <FullscreenButton presentation={presentation} />
                  <div
                    role="group"
                    aria-label="Scene view"
                    className="flex items-center gap-1 rounded-md bg-surface-muted p-0.5"
                  >
                    <Button
                      size="sm"
                      variant={!spatial ? "secondary" : "ghost"}
                      aria-pressed={!spatial}
                      onClick={() => setSpatial(false)}
                    >
                      2D
                    </Button>
                    <Button
                      size="sm"
                      variant={spatial ? "secondary" : "ghost"}
                      aria-pressed={spatial}
                      onClick={() => setSpatial(true)}
                    >
                      3D
                    </Button>
                  </div>
                  {spatial && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={moveSpatial ? "secondary" : "outline"}
                        aria-pressed={moveSpatial}
                        onClick={() => setMoveSpatial(!moveSpatial)}
                      >
                        Move shapes
                      </Button>
                      <label className="flex items-center gap-1.5 text-xs">
                        Graphics
                        <select
                          aria-label="Scene graphics"
                          value={cinematic ? "cinematic" : "simple"}
                          onChange={(event) =>
                            setCinematic(event.currentTarget.value === "cinematic")
                          }
                          className="min-h-8 rounded-md border border-border bg-card px-1.5"
                        >
                          <option value="cinematic">Cinematic</option>
                          <option value="simple">Simple</option>
                        </select>
                      </label>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Undo"
                      title="Undo"
                      disabled={!past.length}
                      onClick={() => restore("undo")}
                    >
                      <Undo2 />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Redo"
                      title="Redo"
                      disabled={!next.length}
                      onClick={() => restore("redo")}
                    >
                      <Redo2 />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Reset view"
                      title="Reset view"
                      onClick={() => setCamera(DEFAULT_SCENE_CAMERA)}
                    >
                      <RotateCcw />
                    </Button>
                  </div>
                </div>
                <div className="lesson-visual-slot">
                  <div className="visualization-stage lesson-custom-canvas-stage relative">
                    <CustomSceneCanvas
                      scene={scene}
                      selection={selected}
                      spatial={spatial}
                      cinematic={cinematic}
                      moveSpatial={moveSpatial}
                      camera={camera}
                      setCamera={setCamera}
                      select={setSelected}
                      instructions={instructions}
                      move={(entry, x, y, record) =>
                        updateObject(
                          entry.id,
                          {
                            x: clampPosition("x", x),
                            y: clampPosition("y", y),
                          },
                          record,
                        )
                      }
                    />
                    {count === 0 && (
                      <div className="pointer-events-none absolute inset-0 grid place-items-center p-4 text-center">
                        <div className="pointer-events-auto rounded-xl border border-border/70 bg-card p-4 shadow-sm">
                          <p className="text-sm font-medium">
                            Add a shape or start from an example.
                          </p>
                          <Button
                            className="mt-2"
                            size="sm"
                            variant="outline"
                            onClick={() => openScene(exampleScene())}
                          >
                            Load graph example
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="lesson-inline-only space-y-2 border-t border-border/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {spatial && (
                      <div role="group" aria-label="Orbit controls" className="flex gap-0.5">
                        {[
                          [ArrowLeft, "Orbit left", -15, 0],
                          [ArrowRight, "Orbit right", 15, 0],
                          [ArrowUp, "Tilt up", 0, 10],
                          [ArrowDown, "Tilt down", 0, -10],
                        ].map(([Icon, label, x, y]) => {
                          const IconComponent = Icon as typeof ArrowLeft;
                          return (
                            <Button
                              key={String(label)}
                              size="icon"
                              variant="outline"
                              aria-label={String(label)}
                              onClick={() =>
                                setCamera((previous) => orbitCamera(previous, Number(x), Number(y)))
                              }
                            >
                              <IconComponent />
                            </Button>
                          );
                        })}
                      </div>
                    )}
                    <label className="flex items-center gap-2 text-xs font-medium">
                      Zoom
                      <input
                        type="range"
                        aria-label="Zoom"
                        value={camera.zoom}
                        min={ORBIT_LIMITS.minZoom}
                        max={ORBIT_LIMITS.maxZoom}
                        className="w-24 accent-primary"
                        onChange={(event) =>
                          setCamera({ ...camera, zoom: event.target.valueAsNumber })
                        }
                      />
                      <span aria-hidden="true" className="text-muted-foreground tabular-nums">
                        {camera.zoom}%
                      </span>
                    </label>
                  </div>
                  <p className="text-xs text-muted-foreground" id={instructions}>
                    {spatial && !moveSpatial
                      ? "Drag or use the arrow keys to orbit the scene."
                      : "Drag a shape or use the arrow keys to move the selected shape."}
                  </p>
                </div>
              </section>
            )}
          </LessonPresentation>
        </div>
        <SceneInspector
          object={object}
          connection={connection}
          objects={scene.objects}
          updateObject={(patch) => object && updateObject(object.id, patch)}
          updateConnection={updateConnection}
          duplicate={duplicateObject}
          remove={removeLayer}
        />
      </div>

      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
        <DialogContent
          className="max-h-[85dvh] overflow-y-auto"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            libraryTrigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Saved scenes</DialogTitle>
            <DialogDescription>Open a scene saved in this browser.</DialogDescription>
          </DialogHeader>
          {library.length === 0 && (
            <p className="text-sm text-muted-foreground">Save your current scene to add it here.</p>
          )}
          <ul className="divide-y divide-border">
            {library.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 py-2">
                <Button
                  variant="ghost"
                  className="min-w-0 justify-start"
                  aria-label={`Open ${entry.name}`}
                  onClick={() => openScene(entry)}
                >
                  <FolderOpen />
                  <span className="truncate">{entry.name}</span>
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Delete ${entry.name}`}
                  onClick={() => deleteScene(entry)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ScenePalette({
  objectCount,
  connectionCount,
  addObject,
  addConnection,
}: {
  objectCount: number;
  connectionCount: number;
  addObject: (kind: ObjectKind) => void;
  addConnection: () => void;
}) {
  return (
    <section aria-label="Add to scene" className="space-y-3">
      {Object.entries(objectGroups).map(([group, kinds]) => (
        <div key={group} className="space-y-1">
          <h3 className="text-xs font-medium text-muted-foreground">{group}</h3>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-1">
            {kinds.map((kind) => {
              const Icon = icons[kind];
              return (
                <Button
                  key={kind}
                  variant="outline"
                  size="sm"
                  disabled={objectCount >= MAX_OBJECTS}
                  className="w-full justify-start"
                  onClick={() => addObject(kind)}
                >
                  <Icon className="text-primary" /> {objectNames[kind]}
                </Button>
              );
            })}
          </div>
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        className="w-full justify-start"
        onClick={addConnection}
        disabled={objectCount < 2 || connectionCount >= MAX_CONNECTIONS}
      >
        <Link2 className="text-primary" /> Connector
      </Button>
    </section>
  );
}
