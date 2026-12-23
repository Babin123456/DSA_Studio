import { z } from "zod";
import { DEFAULT_SCENE_CAMERA, ORBIT_LIMITS } from "./camera";

export const SCENE_WIDTH = 760;
export const SCENE_HEIGHT = 460;
export const MAX_OBJECTS = 60;
export const MAX_CONNECTIONS = 90;
export const MAX_VALUES = 10;

export const objectNames = {
  rectangle: "Rectangle",
  circle: "Circle",
  triangle: "Triangle",
  text: "Text",
  box: "Box",
  sphere: "Sphere",
  cylinder: "Cylinder",
  pyramid: "Pyramid",
  node: "Graph node",
  array: "Array",
  stack: "Stack",
  queue: "Queue",
} as const;

export type ObjectKind = keyof typeof objectNames;
export const objectGroups = {
  "2D shapes": ["rectangle", "circle", "triangle", "text"],
  "3D solids": ["box", "sphere", "cylinder", "pyramid"],
  "Data structures": ["node", "array", "stack", "queue"],
} as const satisfies Record<string, readonly ObjectKind[]>;

const coordinates = {
  x: [-SCENE_WIDTH / 2 + 10, SCENE_WIDTH / 2 - 10],
  y: [-SCENE_HEIGHT / 2 + 10, SCENE_HEIGHT / 2 - 10],
  z: [-180, 180],
} as const;
export const positionAxes = ["x", "y", "z"] as const;
export type PositionAxis = (typeof positionAxes)[number];
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const id = z.uuid();
const objectKinds = Object.keys(objectNames) as ObjectKind[];
const objectSchema = z.object({
  id,
  kind: z.enum(objectKinds),
  label: z.string().max(64),
  color,
  x: z.number().min(coordinates.x[0]).max(coordinates.x[1]),
  y: z.number().min(coordinates.y[0]).max(coordinates.y[1]),
  z: z.number().min(coordinates.z[0]).max(coordinates.z[1]),
  size: z.number().int().min(24).max(180),
  depth: z.number().int().min(12).max(140),
  values: z.array(z.string().max(12)).max(MAX_VALUES),
});

const connectionSchema = z.object({
  id,
  from: id,
  to: id,
  label: z.string().max(64),
  color,
  directed: z.boolean(),
});

const defaultView = { spatial: false, camera: DEFAULT_SCENE_CAMERA };
const viewSchema = z.object({
  spatial: z.boolean(),
  camera: z.object({
    yaw: z.number().min(ORBIT_LIMITS.minYaw).max(ORBIT_LIMITS.maxYaw),
    pitch: z.number().min(ORBIT_LIMITS.minPitch).max(ORBIT_LIMITS.maxPitch),
    zoom: z.number().min(ORBIT_LIMITS.minZoom).max(ORBIT_LIMITS.maxZoom),
  }),
});

export const sceneSchema = z
  .object({
    version: z.literal(1),
    id,
    name: z.string().trim().min(1).max(80),
    objects: z.array(objectSchema).max(MAX_OBJECTS),
    connections: z.array(connectionSchema).max(MAX_CONNECTIONS),
    view: viewSchema.default(defaultView),
  })
  .refine(({ objects, connections }) => {
    const objectsById = new Set(objects.map((object) => object.id));
    const allIds = new Set([...objectsById, ...connections.map((connection) => connection.id)]);
    return (
      allIds.size === objects.length + connections.length &&
      connections.every(
        ({ from, to }) => from !== to && objectsById.has(from) && objectsById.has(to),
      )
    );
  }, "Each object needs a unique ID and connectors must join two existing objects.");

export type CustomScene = z.infer<typeof sceneSchema>;
export type SceneObject = z.infer<typeof objectSchema>;
export type SceneConnection = z.infer<typeof connectionSchema>;
export const sceneColors = ["#54bd98", "#669bf0", "#f2b85f", "#ec8595", "#ae92ee", "#6acbd2"];

export function emptyScene(): CustomScene {
  return {
    version: 1,
    id: crypto.randomUUID(),
    name: "Untitled scene",
    objects: [],
    connections: [],
    view: defaultView,
  };
}

export function clampPosition(axis: PositionAxis, value: number) {
  const [min, max] = coordinates[axis];
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function hasValues(kind: ObjectKind) {
  return kind === "array" || kind === "stack" || kind === "queue";
}

export function isSolid(kind: ObjectKind) {
  return kind === "box" || kind === "sphere" || kind === "cylinder" || kind === "pyramid";
}

export function makeObject(kind: ObjectKind, index: number): SceneObject {
  const values = kind === "stack" ? ["10", "20", "30"] : ["4", "7", "12"];
  return {
    id: crypto.randomUUID(),
    kind,
    label: kind === "node" ? "Node" : objectNames[kind],
    color: sceneColors[index % sceneColors.length],
    x: index === 0 ? 0 : (((index - 1) % 5) - 2) * 122,
    y: index === 0 ? 0 : (1 - (Math.floor((index - 1) / 5) % 3)) * 122,
    z: 0,
    size: hasValues(kind) ? 40 : kind === "node" ? 44 : 86,
    depth: 55,
    values: hasValues(kind) ? values : [],
  };
}

export function makeConnection(from: string, to: string): SceneConnection {
  return { id: crypto.randomUUID(), from, to, label: "", color: "#9baec6", directed: true };
}

export function exampleScene(): CustomScene {
  const objects = [
    { ...makeObject("node", 0), label: "A", x: -155, y: 90 },
    { ...makeObject("node", 1), label: "B", x: 0, y: 145 },
    { ...makeObject("node", 2), label: "C", x: 155, y: 90 },
    { ...makeObject("queue", 3), label: "Traversal queue", x: 0, y: -92, values: ["A", "B", "C"] },
  ];
  const [source, next, target] = objects;
  return {
    ...emptyScene(),
    name: "Graph traversal",
    objects,
    connections: [makeConnection(source.id, next.id), makeConnection(next.id, target.id)],
  };
}
