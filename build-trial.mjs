import { build } from "vite";
import react from "@vitejs/plugin-react";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
// Optional offline edition. Keep the selected clips alongside the HTML.
const library = process.argv[2];
const dir = library ? resolve(library) : resolve(root, "dist");
const clips = library ? JSON.parse(await readFile(resolve(dir, "片库.json"), "utf8")) : [];
const manifest = library
  ? '<script id="trial-clips" type="application/json">' +
    JSON.stringify(clips).replaceAll("<", "\\u003c") +
    "</script>"
  : "";
const bundle = await build({
  configFile: false,
  root,
  plugins: [react()],
  publicDir: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    lib: { entry: resolve(root, "src/trial/main.tsx"), formats: ["iife"], name: "YingchangTrial" },
    write: false,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const output = [bundle].flat().flatMap((b) => b.output);
const js = output.find((f) => f.type === "chunk").code;
const css = output.find((f) => f.fileName.endsWith(".css")).source;
if (!css.includes("data:image/png;base64,")) throw Error("Trial images were not embedded");
const notices = await Promise.all(
  ["react", "react-dom", "lucide-react"].map(
    async (name) => name + "\n" + (await readFile(resolve(root, "node_modules", name, "LICENSE"), "utf8")),
  ),
);
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>映场 · 数字人直播导播台</title>
<style>${css}</style></head><body><div id="root"></div>${manifest}
<script>${js.replaceAll(/<\/script/gi, "<\\/script")}</script>
<!-- Third-party notices
${notices.join("\n")}
--></body></html>`;
await mkdir(dir, { recursive: true });
const filename = library ? "映场-视频导播台.html" : "映场-试播体验版.html";
await writeFile(resolve(dir, filename), html);
console.log("已生成", filename);
