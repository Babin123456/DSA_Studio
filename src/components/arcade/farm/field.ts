import * as T from "three";
import { cropModels, mill, plotBase } from "./models";
import { yieldAt, type Garden, type Crop } from "./garden";

export function farmland(parent: T.Group) {
  const field = new T.Group();
  field.position.set(4, 0.22, 1.8);
  parent.add(field);
  const base = plotBase(false),
    locked = plotBase(true);
  base.scale.set(3.3, 1, 2.6);
  locked.scale.copy(base.scale);
  const { tower, sails } = mill();
  tower.position.set(1.25, 0.1, -0.74);
  tower.scale.setScalar(1.8);
  sails.scale.copy(tower.scale);
  sails.position.set(1.25, 0.89, -0.38);
  field.add(base, locked, tower, sails);
  const rows = Array.from({ length: 4 }, (_, i) => {
    const plants = cropModels();
    const row = new T.Group();
    row.position.set((i - 1.5) * 0.77, 0.105, 0);
    row.add(...Object.values(plants));
    row.scale.set(0.94, 1, 2.3);
    field.add(row);
    return { row, plants };
  });
  field.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return (plot: Garden["plots"][number], growth: number, t: number) => {
    const { progress, harvests } = yieldAt(plot, growth);
    locked.visible = !plot;
    base.visible = !!plot;
    sails.rotation.z = -t * 1.3;
    rows.forEach(({ row, plants }, i) => {
      row.visible = !!plot?.crop;
      if (!plot?.crop) return;
      row.scale.y = harvests ? 1 : 0.15 + progress * 0.85;
      row.rotation.z = 0.045 * Math.sin(3 * t + i);
      for (const key of Object.keys(plants) as Crop[]) plants[key].visible = plot.crop === key;
    });
  };
}
