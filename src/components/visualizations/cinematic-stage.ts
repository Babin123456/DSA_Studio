import { shade, type SceneColor } from "./spatial-geometry";

const dots = Array.from({ length: 44 }, (_, index) => ({
  x: ((index * 83 + 31) % 197) / 197,
  y: ((index * 59 + 14) % 163) / 163,
  size: 0.6 + (index % 5) * 0.22,
  phase: index * 1.8,
}));

export function drawCinematicBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: SceneColor,
  time: number,
  moving: boolean,
) {
  const base = color("--background");
  const primary = color("--primary");
  const blue = "#3479ee";
  const violet = "#8f57e3";
  const cyan = "#21bac8";
  const drift = moving ? Math.sin(time * 0.22) : 0;
  ctx.save();

  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, shade(blue, 18, base));
  background.addColorStop(0.55, shade(primary, 7, base));
  background.addColorStop(1, shade(violet, 20, base));
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const pools = [
    [width * (0.29 + drift * 0.045), height * 0.75, width * 0.55, cyan],
    [width * 0.8, height * (0.16 + drift * 0.07), width * 0.6, violet],
  ] as const;
  for (const [x, y, radius, tint] of pools) {
    const glow = ctx.createRadialGradient(x, y, 4, x, y, radius);
    glow.addColorStop(0, shade(tint, 27, "transparent"));
    glow.addColorStop(0.46, shade(tint, 9, "transparent"));
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Fine guidelines and particles sit behind every projected object.
  ctx.strokeStyle = shade(primary, 15, "transparent");
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  for (let y = height * 0.26; y < height; y += 17) {
    const bend = (y / height) * 12;
    ctx.moveTo(0, y + bend);
    ctx.lineTo(width, y - bend);
  }
  ctx.stroke();

  for (const { x, y, size, phase } of dots) {
    const px = x * width + (moving ? Math.sin(time * 0.75 + phase) * 5 : 0);
    const py = y * height + (moving ? Math.cos(time * 0.55 + phase) * 8 : 0);
    ctx.globalAlpha = moving ? 0.31 + Math.sin(time * 1.5 + phase) * 0.18 : 0.33;
    ctx.fillStyle = phase % 3 < 1 ? cyan : shade(primary, 63, blue);
    ctx.beginPath();
    ctx.arc(px, py, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const frame = ctx.createLinearGradient(0, height, width, 0);
  frame.addColorStop(0, shade(cyan, 50, "transparent"));
  frame.addColorStop(0.47, shade(primary, 16, "transparent"));
  frame.addColorStop(1, shade(violet, 56, "transparent"));
  ctx.strokeStyle = frame;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  drawCompanion(ctx, width - 42, Math.min(74, height * 0.28), color, time, moving);
  ctx.restore();
}

function rounded(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawCompanion(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: SceneColor,
  time: number,
  moving: boolean,
) {
  const bob = moving ? Math.sin(time * 3.25) * 3.5 : 0;
  const sway = moving ? Math.sin(time * 1.6) * 0.085 : 0;
  const eye = moving && time % 4.55 > 4.37 ? 1 : 3.4;
  const primary = color("--primary");
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(sway);

  const halo = ctx.createRadialGradient(0, 4, 8, 0, 4, 31);
  halo.addColorStop(0, shade("#79d3ff", 39, "transparent"));
  halo.addColorStop(1, "transparent");
  ctx.fillStyle = halo;
  ctx.fillRect(-32, -29, 64, 64);

  // The toy floats above a small projector ring.
  ctx.globalAlpha = 0.64;
  ctx.strokeStyle = shade("#4ca8f1", 72, primary);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 20 - bob * 0.55, 20, 4.7, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const body = ctx.createLinearGradient(-18, -17, 16, 14);
  body.addColorStop(0, "#fffaff");
  body.addColorStop(0.35, "#c9eeff");
  body.addColorStop(0.75, "#839fef");
  body.addColorStop(1, "#5c56a4");

  ctx.strokeStyle = "#6755a0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.quadraticCurveTo(-3, -20, 3, -23);
  ctx.stroke();
  ctx.fillStyle = "#ffcd89";
  ctx.beginPath();
  ctx.arc(4, -24, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = body;
  rounded(ctx, -19, -8, 38, 25, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#39456d";
  rounded(ctx, -14, -4, 28, 16, 7);
  ctx.fill();
  ctx.fillStyle = "#a3fff2";
  for (const offset of [-5.9, 5.9]) {
    ctx.beginPath();
    ctx.ellipse(offset, 2, 2.3, eye, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#ade9fa";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 6.1, 2.4, 0.22, Math.PI - 0.22);
  ctx.stroke();
  ctx.restore();
}

export function drawAccentHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  tint: string,
) {
  const glow = ctx.createRadialGradient(x, y, radius * 0.52, x, y, radius * 1.7);
  glow.addColorStop(0, shade(tint, 52, "transparent"));
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius * 1.7, y - radius * 1.7, radius * 3.4, radius * 3.4);
}
