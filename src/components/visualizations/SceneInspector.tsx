import { Copy, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  clampPosition,
  hasValues,
  isSolid,
  MAX_OBJECTS,
  MAX_VALUES,
  objectNames,
  positionAxes,
  type SceneConnection,
  type SceneObject,
} from "@/lib/visualizations/custom-scene";

const selectStyle = "h-9 min-w-0 w-full rounded-md border border-input bg-background px-2 text-sm";

export function SceneInspector({
  object,
  connection,
  objects,
  updateObject,
  updateConnection,
  duplicate,
  remove,
}: {
  object?: SceneObject;
  connection?: SceneConnection;
  objects: SceneObject[];
  updateObject: (patch: Partial<SceneObject>) => void;
  updateConnection: (patch: Partial<SceneConnection>) => void;
  duplicate: () => void;
  remove: () => void;
}) {
  const item = object ?? connection;
  return (
    <section
      aria-label="Inspector"
      className="min-w-0 space-y-4 rounded-xl border border-border/70 bg-card p-4"
    >
      <div>
        <h2 className="font-semibold">Inspector</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {object
            ? objectNames[object.kind]
            : connection
              ? "Connector"
              : "Select something on the canvas or in Layers."}
        </p>
      </div>
      {item && (
        <>
          <label className="grid gap-1 text-xs font-medium">
            Label
            <Input
              value={item.label}
              maxLength={64}
              onChange={(event) =>
                (object ? updateObject : updateConnection)({ label: event.target.value })
              }
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-xs font-medium">
            Color
            <input
              type="color"
              value={item.color}
              className="h-8 w-14 cursor-pointer rounded border border-input bg-background p-0.5"
              onChange={(event) =>
                (object ? updateObject : updateConnection)({ color: event.target.value })
              }
            />
          </label>
        </>
      )}
      {object && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {positionAxes.map((axis) => (
              <label key={axis} className="grid min-w-0 gap-1 text-xs font-medium">
                {axis.toUpperCase()}
                <Input
                  key={object.id + axis + object[axis]}
                  type="number"
                  defaultValue={object[axis]}
                  onBlur={(event) => {
                    const current = event.target;
                    const value = Number.isFinite(current.valueAsNumber)
                      ? clampPosition(axis, current.valueAsNumber)
                      : object[axis];
                    current.value = String(value);
                    if (value !== object[axis]) updateObject({ [axis]: value });
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  className="px-2 tabular-nums"
                />
              </label>
            ))}
          </div>
          <Range
            label="Size"
            min={24}
            max={hasValues(object.kind) ? 70 : 180}
            value={object.size}
            change={(size) => updateObject({ size })}
          />
          {isSolid(object.kind) && object.kind !== "sphere" && (
            <Range
              label="Depth"
              min={12}
              max={140}
              value={object.depth}
              change={(depth) => updateObject({ depth })}
            />
          )}
          {hasValues(object.kind) && (
            <label className="grid min-w-0 gap-1 text-xs font-medium">
              Values
              <Input
                key={object.id + object.values.join(",")}
                defaultValue={object.values.join(", ")}
                maxLength={MAX_VALUES * 14}
                onBlur={(event) => {
                  const input = event.target;
                  const values = input.value
                    .split(",")
                    .map((value) => value.trim().slice(0, 12))
                    .filter(Boolean)
                    .slice(0, MAX_VALUES);
                  input.value = values.join(", ");
                  if (values.join(",") !== object.values.join(",")) updateObject({ values });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
              <span className="text-muted-foreground">
                Separate up to {MAX_VALUES} values with commas.
              </span>
            </label>
          )}
        </>
      )}
      {connection && (
        <>
          <label className="grid gap-1 text-xs font-medium">
            From
            <select
              className={selectStyle}
              value={connection.from}
              onChange={(event) => updateConnection({ from: event.target.value })}
            >
              {objects
                .filter(({ id }) => id !== connection.to)
                .map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label || objectNames[entry.kind]}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium">
            To
            <select
              className={selectStyle}
              value={connection.to}
              onChange={(event) => updateConnection({ to: event.target.value })}
            >
              {objects
                .filter(({ id }) => id !== connection.from)
                .map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label || objectNames[entry.kind]}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={connection.directed}
              className="size-4 accent-primary"
              onChange={(event) => updateConnection({ directed: event.target.checked })}
            />
            Show arrowhead
          </label>
        </>
      )}
      {item && (
        <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3">
          {object && (
            <Button
              size="sm"
              variant="outline"
              onClick={duplicate}
              disabled={objects.length >= MAX_OBJECTS}
            >
              <Copy /> Duplicate
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-destructive" onClick={remove}>
            <Trash2 /> Remove layer
          </Button>
        </div>
      )}
    </section>
  );
}

function Range({
  label,
  min,
  max,
  value,
  change,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  change: (value: number) => void;
}) {
  return (
    <label className="grid gap-1 text-xs font-medium">
      <span className="flex justify-between">
        {label}{" "}
        <span aria-hidden="true" className="text-muted-foreground tabular-nums">
          {value}
        </span>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(event) => change(event.target.valueAsNumber)}
        className="w-full accent-primary"
      />
    </label>
  );
}
