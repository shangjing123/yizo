/// <reference types="vite/client" />
import type { Mouth } from "./articulation";

// Each sheet contains one Ditto head angle, six eyelid poses and a 9 x 5 jaw/lip grid.
const images = import.meta.glob<string>("./media/face-*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const sheets = Object.keys(images)
  .sort()
  .map((key) => {
    const image = new Image();
    image.src = images[key];
    return image;
  });
let loading: Promise<void> | undefined;
export function readyFace() {
  return (loading ??= Promise.all(sheets.map((x) => x.decode())).then(() => {
    if (sheets.length !== 7 || sheets.some((s) => s.naturalWidth !== 2448)) throw Error("未加载完整口型素材");
  }));
}
function surface(w: number, h: number) {
  const node = document.createElement("canvas");
  node.width = w;
  node.height = h;
  return node.getContext("2d")!;
}
function feather(w: number, h: number, inner: number) {
  const ctx = surface(w, h);
  ctx.translate(w / 2, h / 2);
  ctx.scale(w / 2, h / 2);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(inner, "black");
  g.addColorStop((1 + inner) / 2, "rgba(0,0,0,.5)");
  g.addColorStop(1, "transparent");
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  return ctx.canvas;
}
function mask(ctx: CanvasRenderingContext2D, alpha: HTMLCanvasElement, x = 0, y = 0) {
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(alpha, x, y);
  ctx.globalCompositeOperation = "source-over";
}
export function compositor() {
  const head = surface(512, 512),
    jaw = surface(272, 176),
    eye = surface(288, 128),
    out = surface(512, 512);
  const whole = feather(486, 490, 0.68),
    lower = feather(272, 176, 0.76),
    upper = feather(288, 128, 0.63);
  function draw(index: number, m: Mouth, blink: number) {
    const tile = sheets[index];
    head.drawImage(tile, 0, 0, 512, 512, 0, 0, 512, 512);
    if (blink > 0) {
      const t = Math.min(6, blink * 6),
        lo = Math.floor(t);
      function eyelid(i: number) {
        eye.drawImage(tile, i > 0 ? 512 + 288 * (i - 1) : 112, i > 0 ? 0 : 172, 288, 128, 0, 0, 288, 128);
      }
      eyelid(lo);
      if (lo < 6) {
        eye.globalAlpha = t - lo;
        eyelid(lo + 1);
        eye.globalAlpha = 1;
      }
      mask(eye, upper);
      head.drawImage(eye.canvas, 112, 172);
    }
    const x = Math.max(0, Math.min(8, m.open * 8)),
      y = Math.max(0, Math.min(4, m.round * 2 + 2));
    const col = Math.floor(x),
      row = Math.floor(y);
    let sum = 0;
    // Interpolate the four nearest 3D renders. Normalize alpha as each opaque tile is added.
    for (const j of [row, row + 1])
      for (const i of [col, col + 1]) {
        const weight = (1 - Math.abs(x - i)) * (1 - Math.abs(y - j));
        if (weight <= 0) continue;
        sum += weight;
        jaw.globalAlpha = weight / sum;
        jaw.drawImage(tile, i * 272, 512 + j * 176, 272, 176, 0, 0, 272, 176);
      }
    jaw.globalAlpha = 1;
    mask(jaw, lower);
    head.drawImage(jaw.canvas, 120, 284);
  }
  return (mouth: Mouth, sec: number, targets: (HTMLCanvasElement | null)[]) => {
    const time = sec % 10.8;
    const blink = [1.58, 5.22, 8.31].reduce((max, start) => {
      const t = time - start;
      return Math.max(max, t < 0 || t > 0.27 ? 0 : t < 0.09 ? t / 0.09 : 1 - (t - 0.09) / 0.18);
    }, 0);
    const h =
      3 +
      1.42 * Math.sin(sec * 1.38) +
      0.77 * Math.sin(sec * 2.8) +
      0.42 * Math.sin(sec * 4.53) +
      0.32 * mouth.open;
    const i = Math.floor(h);
    draw(i, mouth, blink);
    out.drawImage(head.canvas, 0, 0);
    draw(i + 1, mouth, blink);
    out.globalAlpha = h - i;
    out.drawImage(head.canvas, 0, 0);
    out.globalAlpha = 1;
    // The original registered crop is 512 x 512 in a 940 x 1672 stage.
    out.clearRect(0, 0, 512, 29);
    out.clearRect(0, 29, 13, 483);
    out.clearRect(499, 29, 13, 483);
    mask(out, whole, 13, 29);
    for (const canvas of targets) {
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) continue;
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(1.343444, -0.271808, 0.271808, 1.343444, 71.355, 110.285);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(out.canvas, 0, 0);
    }
    return out.canvas;
  };
}
