import { blend, phrases, rest, trajectory, viseme, type Mouth } from "./articulation";
import characters from "./media/mandarin.txt?raw";
import { readyFace } from "./liveFace";

import { speechPower, type Beat } from "./bodyMotion";
export type PerformanceSample = Mouth & { beat?: Beat };

export const studioVoice = location.hostname === "127.0.0.1" && location.pathname === "/live";
let audio: AudioContext | undefined;

// Resume during the actual Send gesture, before awaiting the server or starting React effects.
export function unlockVoice() {
  if (!studioVoice || !window.AudioContext) return;
  audio ??= new AudioContext({ latencyHint: "interactive" });
  void audio.resume().catch(() => {});
}
interface Callbacks {
  frame: (sample: () => PerformanceSample) => void;
  caption: (line: string) => void;
  done: (error?: string) => void;
}
interface Take {
  text: string;
  at: number;
  end: number;
  power: (seconds: number) => number;
  mouth: (t: number) => Mouth;
}
interface Result {
  audio: string;
  phones: string;
  ends: number[];
  rate: number;
}

export function liveSpeech(text: string, cb: Callbacks) {
  const control = new AbortController();
  const { signal } = control;
  const parts = phrases(text);
  let fallback: SpeechSynthesisUtterance | undefined;
  const nodes = new Set<AudioBufferSourceNode>();
  let watchdog = 0;
  let spoken = false;
  const report = (message: string) => {
    if (!signal.aborted) cb.done(message);
  };
  function browserVoice(index: number, retries = 12) {
    if (signal.aborted) return;
    if (index >= parts.length) return cb.done();
    const engine = window.speechSynthesis;
    const voices = engine?.getVoices().filter((v) => v.localService && /zh[-_]CN/i.test(v.lang)) ?? [];
    const local = voices.find((v) => /ting.?ting|婷婷/i.test(v.name)) ?? voices[0];
    if (!local && engine && retries > 0) {
      watchdog = window.setTimeout(() => browserVoice(index, retries - 1), 150);
      return;
    }
    if (!local) return report("请用「启动实时口播」打开，或安装本机中文语音");
    const line = parts[index];
    const u = (fallback = new SpeechSynthesisUtterance(line));
    u.voice = local;
    u.lang = local.lang;
    u.rate = 1.04;
    let mark = 0,
      offset = 0;
    const reset = (character: number) => {
      mark = performance.now();
      offset = character;
    };
    u.onboundary = (e) => {
      if (e.name === "word") reset(e.charIndex);
    };
    u.onstart = () => {
      if (signal.aborted) return;
      window.clearTimeout(watchdog);
      reset(0);
      cb.caption(line);
      const started = performance.now();
      const read = () => {
        const t = (performance.now() - mark) / 1000;
        let i = offset,
          elapsed = t;
        while (i < line.length) {
          const c = line[i];
          const gap = /[\s，,。！？.!?、]/.test(c);
          const n = (c.charCodeAt(0) - 0x4e00) * 2;
          const duration = gap ? 0.16 : n >= 0 ? 0.228 : /\d/.test(c) ? 0.235 : 0.088;
          if (elapsed < duration) {
            if (gap) return rest;
            const x = elapsed / duration;
            const [start, vowel] = n >= 0 && n < characters.length ? characters.slice(n, n + 2) : [c, c];
            const begin = start === "_" ? rest : viseme(start);
            const peak = viseme(vowel);
            return x < 0.5
              ? blend(begin, peak, (x - 0.12) / 0.38)
              : blend(peak, blend(viseme(vowel, true), rest, 0.56), (x - 0.55) / 0.45);
          }
          elapsed -= duration;
          i++;
        }
        return rest;
      };
      cb.frame(() => {
        const m = read();
        return {
          ...m,
          beat: {
            text: line,
            time: (performance.now() - started) / 1000,
            duration: Math.max(0.4, line.length * 0.23),
            power: m.open,
          },
        };
      });
    };
    u.onerror = () => report("本机朗读失败，请重新发送或打开实时口播启动器");
    u.onend = () => {
      if (!signal.aborted) {
        cb.frame(() => rest);
        browserVoice(index + 1);
      }
    };
    watchdog = window.setTimeout(() => report("没有检测到本机语音，请用启动器打开"), 5000);
    engine.speak(u);
  }

  async function play() {
    if (!studioVoice) return browserVoice(0);
    const ctx = audio;
    if (!ctx) return report("请在口播区点按发送，启用声音");
    if (ctx.state !== "running")
      await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, 1500))]);
    if (signal.aborted) return;
    if (ctx.state !== "running") return report("请允许浏览器播放声音后重试");
    const timeline: Take[] = [];
    let highlighted: Take | undefined;
    let queued = true;
    // One audio clock drives both windows. Advance the caption only when its buffer begins.
    cb.frame(() => {
      const t = ctx.currentTime;
      const current = timeline.find((take) => t >= take.at && t < take.end);
      if (!current) return rest;
      if (current !== highlighted) {
        highlighted = current;
        cb.caption(current.text);
      }
      const time = t - current.at;
      return {
        ...current.mouth(time),
        beat: { text: current.text, time, duration: current.end - current.at, power: current.power(time) },
      };
    });
    for (const line of parts) {
      if (signal.aborted) return;
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: line }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      });
      if (!response.ok) throw Error("配音失败");
      const { audio: encoded, phones, ends, rate }: Result = await response.json();
      if (signal.aborted) return;
      const bytes = Uint8Array.from(atob(encoded), (v) => v.charCodeAt(0));
      const samples = new Int16Array(bytes.buffer);
      const track = ctx.createBuffer(1, samples.length, rate);
      const pcm = track.getChannelData(0);
      for (let i = 0; i < samples.length; i++) pcm[i] = samples[i] / 32768;
      const mouth = trajectory(phones, ends, pcm, rate);
      const source = ctx.createBufferSource();
      source.buffer = track;
      source.connect(ctx.destination);
      const previous = timeline.at(-1);
      const at = Math.max(
        ctx.currentTime + 0.025,
        previous ? previous.end + (/[。！？!?]$/.test(previous.text) ? 0.12 : 0.015) : 0,
      );
      timeline.push({ at, end: at + track.duration, mouth, text: line, power: speechPower(pcm, rate) });
      source.onended = () => {
        nodes.delete(source);
        source.disconnect();
        if (!queued && !nodes.size && !signal.aborted) cb.done();
      };
      nodes.add(source);
      source.start(at);
      spoken = true;
    }
    queued = false;
    if (!nodes.size && !signal.aborted) cb.done();
  }

  void readyFace().then(
    async () => {
      if (signal.aborted) return;
      try {
        await play();
      } catch {
        if (signal.aborted) return;
        if (!spoken && !studioVoice) return report("无法使用本机语音");
        report(
          spoken ? "后续口播合成中断，请重新发送剩余内容" : "合成失败，请检查文字或重开「启动实时口播」",
        );
      }
    },
    () => report("口型素材加载失败，请重新打开导播台"),
  );
  return () => {
    control.abort();
    clearTimeout(watchdog);
    for (const node of nodes) {
      node.onended = null;
      node.stop();
      node.disconnect();
    }
    if (fallback) {
      fallback.onend = fallback.onerror = fallback.onstart = fallback.onboundary = null;
      window.speechSynthesis.cancel();
    }
    cb.frame(() => rest);
  };
}
