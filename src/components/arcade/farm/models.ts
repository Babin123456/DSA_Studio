import * as T from "three";

// Batch each rigid part into one draw call. All shapes use local +Y as up.
export class Model {
  private vertices: number[] = [];
  private colors: number[] = [];
  private matrix = new T.Matrix4();
  private point = new T.Vector3();
  private tint = new T.Color();

  private shape(
    geometry: T.BufferGeometry,
    hex: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tilt = 0,
  ) {
    this.matrix
      .makeRotationZ(tilt)
      .scale(this.point.set(w, h, d))
      .setPosition(x, y, z);
    this.tint.set(hex);
    const positions = geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      this.point.fromBufferAttribute(positions, i).applyMatrix4(this.matrix);
      this.vertices.push(this.point.x, this.point.y, this.point.z);
      this.colors.push(this.tint.r, this.tint.g, this.tint.b);
    }
  }
  box(hex: string, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    this.shape(block, hex, x, y, z, w, h, d, tilt);
  }
  ball(hex: string, x: number, y: number, z: number, w: number, h = w, d = w, tilt = 0) {
    this.shape(round, hex, x, y, z, w, h, d, tilt);
  }
  cone(hex: string, x: number, y: number, z: number, r: number, h: number) {
    this.shape(pointed, hex, x, y, z, r, h, r);
  }
  mesh() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(this.vertices, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    geo.computeVertexNormals();
    return new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true }));
  }
}
const block = new T.BoxGeometry().toNonIndexed();
const round = new T.DodecahedronGeometry(1);
const pointed = new T.ConeGeometry(1, 1, 6).toNonIndexed();

export function cloud() {
  const m = new Model();
  for (const [x, y, r] of [
    [-0.27, 0, 0.16],
    [-0.12, 0.045, 0.21],
    [0.065, 0.085, 0.24],
    [0.26, 0, 0.17],
    [0, -0.04, 0.21],
  ]) {
    m.ball("#f7fbff", x, y, 0, r, r * 0.77, r * 0.81);
  }
  return m.mesh();
}

export function forest() {
  const m = new Model();
  m.box("#925035", 0, 0.13, 0, 0.055, 0.32, 0.055);
  m.cone("#146d58", 0, 0.24, 0, 0.145, 0.29);
  m.cone("#23925e", 0, 0.33, 0, 0.123, 0.26);
  m.cone("#58bc61", 0, 0.415, 0, 0.095, 0.22);
  return m.mesh();
}

export function peaks() {
  const m = new Model();
  for (const [x, z, s] of [
    [0, 0, 1],
    [-0.19, 0.08, 0.65],
    [0.18, 0.07, 0.52],
  ]) {
    m.cone("#878b9d", x, 0.17 * s, z, 0.235 * s, 0.52 * s);
    m.cone("#fcfffe", x, 0.337 * s, z, 0.09 * s, 0.2 * s);
  }
  return m.mesh();
}

export function plotBase(locked: boolean) {
  const m = new Model();
  m.box("#764331", 0, 0.016, 0, 1.03, 0.095, 0.84);
  m.box(locked ? "#72ad53" : "#b56b3e", 0, 0.073, 0, 1, 0.035, 0.81);
  for (let j = -1; j <= 1; j++) {
    m.box(locked ? "#8bc063" : "#824227", 0, 0.096, j * 0.23, 0.9, 0.026, 0.16);
  }
  const wood = locked ? "#9c785c" : "#f4bd78";
  for (const side of [-1, 1]) {
    for (const z of [-0.38, 0, 0.38]) m.box(wood, 0.485 * side, 0.157, z, 0.053, 0.195, 0.05);
    m.box(wood, 0.485 * side, 0.18, 0, 0.036, 0.05, 0.81);
    m.box(wood, 0.24 * side, 0.16, -0.38, 0.5, 0.06, 0.05);
  }
  m.box(wood, 0, 0.154, -0.38, 0.05, 0.21, 0.05);
  if (locked) {
    m.box("#f4af45", 0, 0.26, 0, 0.3, 0.23, 0.09);
    m.box("#6d492e", 0, 0.27, 0.05, 0.05, 0.09, 0.02);
    m.box("#e6f0ff", 0, 0.45, 0, 0.18, 0.045, 0.05);
    for (const sign of [-1, 1]) m.box("#e6f0ff", 0.08 * sign, 0.38, 0, 0.038, 0.16, 0.05);
  }
  return m.mesh();
}

export function cropModels() {
  const wheat = new Model(),
    carrots = new Model(),
    pumpkins = new Model();
  for (let j = -1; j <= 1; j++)
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.207,
        z = j * 0.23;
      const h = 0.24 + 0.05 * Math.cos(i * 4 + j);
      for (const sign of [-1, 1]) {
        wheat.box("#bba439", x + sign * 0.04, h / 2, z, 0.017, h, 0.017);
        wheat.ball("#ffca36", x + sign * 0.04, h, z, 0.04, 0.1, 0.039, sign * 0.17);
        wheat.ball("#ffec71", x + sign * 0.04, h + 0.06, z, 0.028, 0.054, 0.027, sign * 0.23);
        wheat.ball("#97b633", x + sign * 0.052, 0.1, z, 0.025, 0.083, 0.016, -sign * 0.5);
        carrots.ball("#4cbe47", x + 0.045 * sign, 0.167, z, 0.036, 0.1, 0.029, -sign * 0.45);
      }
      carrots.ball("#ff7a18", x, 0.03, z, 0.081, 0.111, 0.082);
      carrots.ball("#98dc43", x, 0.184, z, 0.033, 0.117, 0.035);
      for (let k = 0; k < 5; k++) {
        const a = k * Math.PI * 0.4;
        pumpkins.ball(
          k % 2 ? "#ff9736" : "#fa671f",
          x + 0.049 * Math.cos(a),
          0.077,
          z + 0.049 * Math.sin(a),
          0.067,
          0.095,
          0.068,
        );
      }
      pumpkins.box("#477739", x, 0.184, z, 0.032, 0.063, 0.03, 0.18);
      pumpkins.ball("#8cc742", x + 0.044, 0.183, z, 0.048, 0.02, 0.036);
    }
  return { wheat: wheat.mesh(), carrots: carrots.mesh(), pumpkins: pumpkins.mesh() };
}

export function mill() {
  const m = new Model(),
    sails = new Model();
  m.box("#ffe7b3", 0, 0.215, 0, 0.27, 0.48, 0.26);
  m.cone("#d34539", 0, 0.54, 0, 0.258, 0.226);
  m.box("#683c2e", 0, 0.085, 0.136, 0.087, 0.17, 0.015);
  m.box("#83c4d9", 0.137, 0.26, 0, 0.01, 0.088, 0.07);
  m.box("#9b412a", 0, 0.045, 0, 0.315, 0.09, 0.308);
  m.box("#83492f", 0, 0.438, 0.2, 0.048, 0.048, 0.18);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    sails.box("#83492f", -0.16 * Math.sin(a), 0.16 * Math.cos(a), 0, 0.023, 0.34, 0.026, a);
    sails.box("#fff3cb", -0.216 * Math.sin(a), 0.216 * Math.cos(a), 0.011, 0.073, 0.21, 0.022, a);
  }
  sails.ball("#ec6531", 0, 0, 0.034, 0.056);
  return { tower: m.mesh(), sails: sails.mesh() };
}

export function basket() {
  const m = new Model();
  m.box("#995226", 0, 0.07, 0, 0.198, 0.14, 0.165);
  for (const y of [0.04, 0.12]) m.box("#fac169", 0, y, 0, 0.215, 0.026, 0.178);
  for (let i = 0; i < 5; i++)
    m.ball("#ffcf42", 0.06 * Math.sin(3.5 * i), 0.158, 0.04 * Math.cos(3.5 * i), 0.045);
  return m.mesh();
}
