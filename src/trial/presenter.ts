/// <reference types="vite/client" />
import levels from "./media/levels.json";
import { scripts } from "./model";

// Vite emits media URLs for the web app and inlines the same files in the offline build.
const media = import.meta.glob<string>("./media/s*.mp4", { eager: true, query: "?url", import: "default" });
const recordings = new Map<string, string>();
scripts.forEach(([, text], index) => {
  const clip = media["./media/s" + index + ".mp4"];
  if (clip) recordings.set(text, clip);
});
export const presenterReady = recordings.size === scripts.length;
export function presenterClip(text: string) {
  return recordings.get(text);
}

// The timing marks are seconds on each recorded track, independent of the session clock.
const captions: [number, string][][] = [
  [
    [0, "今天 79 元就能抵 100 元"],
    [3.06, "周末到店也能用哦！"],
  ],
  [
    [0, "到店结账时打开团购订单"],
    [3, "向店员出示核销码就可以啦。"],
  ],
  [
    [0, "这张 100 元代金券"],
    [2.48, "直播间只要 79 元"],
    [4.65, "点开下方链接"],
    [6.03, "就能看到适用门店。"],
  ],
  [
    [0, "欢迎新进来的朋友们！"],
    [2.36, "想去星悦广场的哪家店？"],
    [4.75, "在公屏上告诉我吧。"],
  ],
  [
    [0, "大家下单前记得看看"],
    [2.25, "适用门店和有效期"],
    [4.17, "部分特价商品不参加活动哦。"],
  ],
];

export function presenterCaption(text: string, seconds: number) {
  const cues = captions[scripts.findIndex(([, line]) => line === text)];
  return cues?.filter(([start]) => seconds >= start).at(-1)?.[1] ?? text;
}

export function presenterBeat(text: string, time: number, duration: number) {
  const index = scripts.findIndex(([, line]) => line === text);
  const cues = captions[index];
  if (!cues) return;
  const next = cues.findIndex(([start]) => start > time);
  const [start, line] = cues[next === -1 ? cues.length - 1 : Math.max(0, next - 1)];
  return {
    text: line,
    time: time - start,
    duration: (cues[next]?.[0] ?? duration) - start,
    power: (levels[index]?.[Math.floor(time * 25)] ?? 0) / 100,
  };
}
