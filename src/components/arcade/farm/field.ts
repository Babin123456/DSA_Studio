import * as T from "three";
import { basket, cloud, cropModels, mill, plotBase } from "./models";
import { siteFrame } from "./earth";
import { sites, yieldAt, type Garden } from "./garden";

export function makeFields(planet: T.Group, reduced: boolean) {
  const plants = cropModels();
  const bin = basket();
  const open = plotBase(false),
    locked = plotBase(true),
    windmill = mill(),
    puff = cloud();
  const drop = new T.BoxGeometry(0.011, 0.078, 0.011);
  const water = new T.MeshBasicMaterial({ color: 0xa8f4ff, transparent: true, opacity: 0.78 });
  const circle = new T.RingGeometry(0.68, 0.694, 64);
  const gold = new T.MeshBasicMaterial({ color: 0xffe17b, side: T.DoubleSide });
  const white = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
  const hitBox = new T.BoxGeometry(1.27, 0.55, 1.04);
  const invisible = new T.MeshBasicMaterial({ visible: false });
  return sites.map((site, index) => {
    const root = siteFrame(site.lon, site.lat);
    planet.add(root);
    const field = open.clone(),
      gate = locked.clone();
    const ring = new T.Mesh(circle, white);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.066;
    const tower = windmill.tower.clone(),
      sails = windmill.sails.clone();
    tower.position.set(-0.46, 0.0, -0.68);
    sails.position.set(-0.46, 0.438, -0.4);
    const store = bin.clone();
    store.position.set(0.62, -0.02, 0.04);
    root.add(store);
    const target = new T.Mesh(hitBox, invisible);
    target.position.y = 0.18;
    const leaves = {
      wheat: plants.wheat.clone(),
      carrots: plants.carrots.clone(),
      pumpkins: plants.pumpkins.clone(),
    };
    const rain = new T.InstancedMesh(drop, water, 78);
    const cloudBank = puff.clone();
    cloudBank.position.set(0.28, 1.17, -0.29);
    const matrix = new T.Matrix4();
    root.add(target, field, gate, tower, sails, ring, rain, cloudBank, ...Object.values(leaves));
    let rainAmount = 0;
    return {
      target,
      root,
      animate(
        garden: Garden,
        selected: boolean,
        growth: number,
        raining: boolean,
        dt: number,
        time: number,
      ) {
        const plot = garden.plots[index];
        const { progress, harvests } = yieldAt(plot, growth);
        gate.visible = !plot;
        field.visible = tower.visible = sails.visible = !!plot;
        if (!reduced) sails.rotation.z = -time * 1.8;
        store.visible = harvests > 0;
        ring.visible = selected;
        ring.material = harvests ? gold : white;
        ring.scale.setScalar(1 + (reduced ? 0 : 0.027 * Math.sin(time * 3)));
        for (const plant of Object.values(leaves)) plant.visible = false;
        if (plot?.crop) {
          const plant = leaves[plot.crop];
          plant.visible = true;
          plant.position.y = 0.108;
          plant.scale.y = 0.07 + 0.93 * Math.sqrt(progress);
          plant.rotation.x = reduced ? 0 : 0.033 * Math.sin(time * 2.5 + index);
        }
        const wet = !!plot && raining;
        rainAmount = T.MathUtils.damp(rainAmount, wet ? 1 : 0, 5, dt);
        rain.visible = cloudBank.visible = rainAmount > 0.01;
        if (!rain.visible) return;
        cloudBank.scale.setScalar(rainAmount * 1.09);
        cloudBank.position.x = 0.23 + (reduced ? 0 : 0.12 * Math.sin(time * 0.88));
        if (reduced) {
          rain.visible = false;
          return;
        }
        for (let i = 0; i < rain.count; i++) {
          const f = (i * 0.735 + time * (1.5 + (i % 5) * 0.12)) % 1;
          const x = (((i * 0.618) % 1) - 0.5) * 0.96 + 0.19 * (1 - f);
          const z = (((i * 0.371) % 1) - 0.5) * 0.79 - 0.22 * (1 - f);
          const splash = f > 0.92;
          const size = rainAmount * (splash ? 2 : 1);
          matrix.makeScale(size, splash ? 0.12 : rainAmount, size);
          matrix.setPosition(x, 0.122 + (1 - f) * 0.94, z);
          rain.setMatrixAt(i, matrix);
        }
        rain.instanceMatrix.needsUpdate = true;
      },
    };
  });
}
