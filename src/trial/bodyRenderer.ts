import { arms, type Vec, type Posture } from "./bodyMotion";
import { body, card, wave, hearts, openHands, sources, type Surface } from "./bodySurfaces";
import { vertex, fragment } from "./bodyShaders";

const assets = new Map<string, HTMLImageElement>();
let loading: Promise<void> | undefined;
export function readyBody() {
  return (loading ??= Promise.all(
    Object.entries(sources).map(async ([name, url]) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      assets.set(name, img);
    }),
  ).then(() => {}));
}

function silhouette(surface: Surface) {
  const canvas = document.createElement("canvas");
  const [x, y, w, h] = surface.box;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(-x, -y);
  ctx.filter = "blur(" + surface.feather + "px)";
  ctx.fillStyle = "white";
  ctx.fill(new Path2D(surface.path));
  return canvas;
}

export function makeRenderer() {
  const output = document.createElement("canvas");
  output.width = 940;
  output.height = 1672;
  const gl = output.getContext("webgl2", {
    alpha: false,
    antialias: true,
    depth: true,
    powerPreference: "low-power",
  });
  if (!gl) throw Error("需要 WebGL 2");
  const g = gl;
  const program = g.createProgram()!;
  for (const [kind, source] of [
    [g.VERTEX_SHADER, vertex],
    [g.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = g.createShader(kind)!;
    g.shaderSource(shader, source);
    g.compileShader(shader);
    if (!g.getShaderParameter(shader, g.COMPILE_STATUS)) throw Error(String(g.getShaderInfoLog(shader)));
    g.attachShader(program, shader);
    g.deleteShader(shader);
  }
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) throw Error(String(g.getProgramInfoLog(program)));
  g.useProgram(program);
  const attr = g.getAttribLocation(program, "grid");
  const loc = (name: string) => g.getUniformLocation(program, name);
  const [
    kind,
    rect,
    chest,
    shoulders,
    head,
    root,
    joint,
    angles,
    anchor,
    action,
    recorded,
    shadow,
    armL,
    armR,
  ] = [
    "kind",
    "rect",
    "chest",
    "shoulders",
    "head",
    "root",
    "joint",
    "angles",
    "anchor",
    "action",
    "recorded",
    "shadow",
    "armL",
    "armR",
  ].map(loc);
  ["photo", "matte", "face"].forEach((key, i) => g.uniform1i(loc(key), i));
  function grid(w: number, h: number) {
    const vao = g.createVertexArray();
    g.bindVertexArray(vao);
    const points = [];
    const indices = [];
    for (let y = 0; y <= h; y++)
      for (let x = 0; x <= w; x++) {
        points.push(x / w, y / h);
        const i = y * (w + 1) + x;
        if (x < w && y < h) indices.push(i, i + 1, i + w + 1, i + 1, i + w + 1, i + w + 2);
      }
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array(points), g.STATIC_DRAW);
    g.enableVertexAttribArray(attr);
    g.vertexAttribPointer(attr, 2, g.FLOAT, false, 8, 0);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), g.STATIC_DRAW);
    return () => {
      g.bindVertexArray(vao);
      g.drawElements(g.TRIANGLES, indices.length, g.UNSIGNED_SHORT, 0);
    };
  }
  const plane = grid(1, 1),
    torso = grid(74, 128),
    limb = grid(48, 56),
    palm = grid(46, 40);
  const bind = (unit: number, tex: WebGLTexture) => {
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, tex);
  };
  function texture(img?: TexImageSource) {
    const t = g.createTexture()!;
    bind(0, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, img ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR);
    if (img) {
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img);
      g.generateMipmap(g.TEXTURE_2D);
    }
    return t;
  }
  const textures = Object.fromEntries([...assets].map(([name, img]) => [name, texture(img)]));
  const masks = new Map(
    [body, card, wave, ...openHands, ...hearts].map((surface) => [surface, texture(silhouette(surface))]),
  );
  const face = texture();
  g.enable(g.BLEND);
  g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
  g.viewport(0, 0, output.width, output.height);
  function use(id: number, s: Surface) {
    bind(0, textures[s.source]);
    bind(1, masks.get(s)!);
    g.uniform1i(kind, id);
    g.uniform4fv(rect, s.box);
  }
  function arm(id: number, start: Vec, end: Vec, side: number, u: number) {
    g.uniform1i(kind, id);
    g.uniform3fv(root, start);
    g.uniform3fv(joint, end);
    g.uniform4f(anchor, 0, 0, side, 0);
    g.uniform1f(action, u);
    limb();
  }

  const framing = loc("framing");
  function render(p: Posture, source: HTMLCanvasElement | HTMLVideoElement, scale=1) {
    g.uniform1f(framing,scale);
    if (g.isContextLost()) throw Error("图形上下文丢失");
    bind(2, face);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source);
    g.uniform1i(recorded, source instanceof HTMLVideoElement ? 1 : 0);
    g.uniform4f(chest, p.sway, p.breath, p.turn, p.lean);
    g.uniform3f(head, p.nod, p.tilt, p.clock);
    const pair = arms(p);
    const [left, right] = pair;
    for (const h of pair)
      g.uniform4f(h.side < 0 ? armL : armR, h.elbow[0], h.elbow[1], h.wrist[0], h.wrist[1]);
    g.uniform4f(
      shoulders,
      p.shoulders[0],
      p.shoulders[1],
      left.elbow[0] - left.shoulder[0] + 17,
      right.elbow[0] - right.shoulder[0] - 8,
    );
    g.uniform2f(shadow, 0, 0);
    g.uniform4f(rect, 0, 0, 941, 1672);
    g.uniform1i(kind, 0);
    bind(0, textures.atrium);
    bind(1, masks.get(body)!);
    g.disable(g.DEPTH_TEST);
    plane();
    // Sleeve cuffs sit in front of the upper arms, but behind both forearms.
    bind(0, textures.neutral);
    g.clear(g.DEPTH_BUFFER_BIT);
    g.enable(g.DEPTH_TEST);
    for (const h of pair) arm(2, h.shoulder, h.elbow, h.side, h.extend);
    g.disable(g.DEPTH_TEST);
    use(1, body);
    torso();
    g.enable(g.DEPTH_TEST);
    for (const h of pair) arm(3, h.elbow, h.wrist, h.side, h.extend);
    g.disable(g.DEPTH_TEST);
    if (p.lift > 0) {
      for (const [i, h] of pair.entries()) {
        if (!h.extend) continue;
        let pivot: Vec = h.wrist;
        let x: number, y: number;
        if (p.gesture === "offer") {
          if (i) break;
          use(7, card);
          pivot = [
            (left.wrist[0] + right.wrist[0]) * 0.5,
            (left.wrist[1] + right.wrist[1]) * 0.5,
            left.wrist[2],
          ];
          x = 481;
          y = 1240;
        } else if (p.gesture === "wave") {
          use(4, wave);
          x = 138;
          y = 577;
        } else if (p.gesture === "explain") {
          use(5, openHands[i]);
          x = i ? 770 : 206;
          y = i ? 1264 : 1270;
        } else {
          use(6, hearts[i]);
          x = i ? 1187 : 882;
          y = 716;
        }
        g.uniform4f(anchor, x, y, h.side, p.accent);
        g.uniform3fv(root, pivot);
        g.uniform4f(angles, h.pitch, h.yaw, h.roll, h.scale);
        g.uniform2f(shadow, -3, 9);
        palm();
        g.uniform2f(shadow, 0, 0);
        palm();
      }
    }
    return output;
  }
  return { render, dispose: () => g.getExtension("WEBGL_lose_context")?.loseContext() };
}
