import { phrases, trajectory, rest, type Mouth } from "./articulation";
import { pauseBetween } from "./rundown";
import { readyFace, compositor } from "./liveFace";
import { director, speechPower } from "./bodyMotion";
import { makeRenderer, readyBody } from "./bodyRenderer";

type Part = { start: number; end: number; text: string; sample: (s: number) => Mouth };
type Film = { title: string; product: string; price: string; note: string };
type Track = { buffer: AudioBuffer; parts: Part[] };
type Feedback = (value: string) => void;
const aborted = () => new Error("已停止制作，原素材不变。");
const clamp = (v: number) => Math.min(1, Math.max(0, v));

// Short-time energy and zero crossings estimate opening and lip rounding for imported audio.
// This is intentionally separate from the phoneme timeline used for synthesized speech.
export function envelopes(samples: Float32Array, rate: number) {
  const step = Math.round(rate * 0.018),
    n = Math.ceil(samples.length / step);
  const rms = new Float32Array(n),
    crossings = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0,
      z = 0;
    const end = Math.min(samples.length, (i + 1) * step);
    for (let j = i * step; j < end; j++) {
      sum += samples[j] ** 2;
      if (j > 0 && samples[j] > 0 !== samples[j - 1] > 0) z++;
    }
    rms[i] = Math.sqrt(sum / step);
    crossings[i] = z / step;
  }
  const levels = rms.slice().sort();
  const peak = Math.max(0.005, levels[Math.floor(0.94 * n)]);
  const floor = Math.max(0.001, Math.min(peak * 0.23, levels[Math.floor(0.15 * n)] * 1.65));
  return (seconds: number): Mouth => {
    const i = Math.floor(((seconds + 0.016) * rate) / step);
    const e = 0.47 * (rms[i] || 0) + 0.26 * (rms[i - 1] || 0) + 0.27 * (rms[i + 1] || 0);
    if (e <= floor) return rest;
    const power = clamp((e - floor) / (peak - floor));
    const noise = clamp((crossings[i] || 0) * 10);
    return {
      open: (0.13 + 0.74 * Math.sqrt(power)) * (1 - noise * 0.56),
      round: (0.42 - noise) * Math.sqrt(power),
    };
  };
}

async function prepare(
  ctx: AudioContext,
  input: File | string,
  signal: AbortSignal,
  status: Feedback,
): Promise<Track> {
  if (typeof input !== "string") {
    if (input.size > 120 * 1024 * 1024) throw Error("文件大于 120 MB，请先截取短片。");
    status("正在本机读取原声…");
    const buffer = await ctx.decodeAudioData(await input.arrayBuffer()).catch(() => {
      throw Error("没有读到可用音轨。请选含 AAC 音频的 MP4，或使用 WAV、MP3 文件。");
    });
    if (buffer.duration > 90.1 || buffer.duration < 0.5) throw Error("请选择 0.5 至 90 秒的短片。");
    const mono = new Float32Array(buffer.length);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const track = buffer.getChannelData(ch);
      for (let i = 0; i < mono.length; i++) mono[i] += track[i] / buffer.numberOfChannels;
    }
    if (!mono.some((v) => Math.abs(v) > 0.001)) throw Error("音轨没有可识别的声音。");
    return {
      buffer,
      parts: [{ start: 0, end: buffer.duration, text: "", sample: envelopes(mono, buffer.sampleRate) }],
    };
  }
  const lines = phrases(input).filter((v) => /[\p{L}\p{N}]/u.test(v));
  if (!lines.length || input.length > 350) throw Error("短片请填写 1–350 字。长稿请在直播导播台播出。");
  const parts: Part[] = [],
    audio: Float32Array[] = [];
  let offset = 0;
  for (const [i, text] of lines.entries()) {
    if (signal.aborted) throw aborted();
    status("合成台词　" + (i + 1) + " / " + lines.length);
    const res = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
    });
    if (!res.ok) throw Error("第 " + (i + 1) + " 句合成失败，请检查台词。");
    const raw = await res.json();
    const ints = new Int16Array(Uint8Array.from(atob(raw.audio), (v) => v.charCodeAt(0)).buffer);
    const pcm = Float32Array.from(ints, (v) => v / 32768);
    if (raw.rate !== 24000) throw Error("当前语音版本不匹配。");
    const start = offset / 24000;
    offset += pcm.length;
    audio.push(pcm);
    parts.push({ text, start, end: offset / 24000, sample: trajectory(raw.phones, raw.ends, pcm, 24000) });
    offset += Math.round((i === lines.length - 1 ? 0.25 : pauseBetween(text, i + 2)) * 24000);
  }
  const buffer = ctx.createBuffer(1, offset, 24000);
  audio.forEach((pcm, i) => buffer.copyToChannel(pcm, 0, Math.round(parts[i].start * 24000)));
  return { buffer, parts };
}
function decorate(c: CanvasRenderingContext2D, f: Film, caption: string) {
  function box(x: number, y: number, w: number, h: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  const draw = (s: string, x: number, y: number, size: number, col: string, max = 640) => {
    c.font = "bold " + size + "px PingFang SC, sans-serif";
    c.textAlign = "center";
    c.fillStyle = col;
    c.fillText(s, x, y, max);
  };
  if (f.product) {
    const g = c.createLinearGradient(0, 0, 0, 425);
    g.addColorStop(0, "#542282");
    g.addColorStop(0.55, "#ac5599d9");
    g.addColorStop(1, "#ffaf7600");
    c.fillStyle = g;
    c.fillRect(0, 0, 720, 430);
    draw(f.title, 360, 117, 44, "white", 620);
    box(74, 156, 572, 172, 24, "#ee7c37");
    box(74, 148, 572, 170, 24, "#fffbf0");
    box(95, 168, 132, 130, 20, "#f15f36");
    draw("今日", 161, 222, 36, "white");
    draw("推荐", 161, 267, 36, "white");
    draw(f.product, 432, 213, 34, "#342437", 360);
    draw("¥ " + f.price, 432, 286, 61, "#e54d19", 370);
    box(0, 1210, 720, 72, 0, "#722fa8");
    draw(f.note, 360, 1255, 27, "white", 665);
  }
  box(524, 21, 166, 46, 11, "#1a122a88");
  draw("AI 合成内容", 607, 52, 23, "white");
  if (caption) {
    const rows = caption.match(/.{1,16}/gu) ?? [];
    const y = 1155 - rows.length * 52;
    box(36, y, 648, rows.length * 52 + 18, 16, "#110e21a8");
    rows.forEach((s, i) => draw(s, 360, y + 45 + i * 52, 34, "white", 605));
  }
}

export async function record(
  canvas: HTMLCanvasElement,
  input: File | string,
  film: Film,
  signal: AbortSignal,
  status: Feedback,
) {
  const mime = [
    "video/mp4;codecs=avc1.42002a,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm",
  ].find((t) => window.MediaRecorder?.isTypeSupported(t));
  if (!mime || !canvas.captureStream) throw Error("当前浏览器无法导出，请使用新版 Chrome。");
  const ctx = new AudioContext({ sampleRate: 48000 });
  let renderer: ReturnType<typeof makeRenderer> | undefined;
  let stream: MediaStream | undefined;
  try {
    await ctx.resume();
    const [{ buffer, parts }] = await Promise.all([
      prepare(ctx, input, signal, status),
      readyBody(),
      readyFace(),
    ]);
    if (signal.aborted) throw aborted();
    const drive = director(),
      face = compositor(),
      c = canvas.getContext("2d")!;
    const power = speechPower(buffer.getChannelData(0), buffer.sampleRate);
    renderer = makeRenderer();
    const paint = (t: number) => {
      const part = parts.find((p) => p.start <= t && p.end > t);
      const value = part ? part.sample(t - part.start) : rest;
      const beat = part
        ? { text: part.text, time: t - part.start, duration: part.end - part.start, power: power(t) }
        : undefined;
      const body = drive(t, beat, undefined, false, !!film.product);
      const picture = renderer!.render(body, face(value, t, []), film.product ? 0.72 : 1);
      c.drawImage(picture, 0, 0, 720, 1280);
      decorate(c, film, part?.text || "");
    };
    paint(0);
    const src = ctx.createBufferSource(),
      dest = ctx.createMediaStreamDestination();
    src.buffer = buffer;
    src.connect(dest);
    stream = canvas.captureStream(30);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    const rec = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 4800000,
      audioBitsPerSecond: 160000,
    });
    const chunks: Blob[] = [];
    return await new Promise<Blob>((resolve, reject) => {
      let raf = 0,
        problem = "";
      const done = (error = "") => {
        if (problem) return;
        problem = error;
        cancelAnimationFrame(raf);
        src.onended = null;
        if (rec.state !== "inactive") rec.stop();
        else if (error) reject(Error(error));
      };
      const hide = () => {
        if (document.hidden) done("切换标签页会导致丢帧，请保持当前页可见并重试。");
      };
      const cancel = () => done(aborted().message);
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onerror = () => done("视频编码失败，请使用新版 Chrome 重试。");
      rec.onstop = () => {
        document.removeEventListener("visibilitychange", hide);
        signal.removeEventListener("abort", cancel);
        if (problem || !chunks.length) reject(Error(problem || "没有录到有效画面。"));
        else resolve(new Blob(chunks, { type: mime.split(";")[0] }));
      };
      rec.start(1000);
      const start = ctx.currentTime + 0.09;
      const tick = () => {
        try {
          const t = Math.max(0, ctx.currentTime - start);
          paint(t);
          status("正在制作　" + Math.floor(Math.min(99, (t / buffer.duration) * 100)) + "%　请保持此页可见");
          raf = requestAnimationFrame(tick);
        } catch {
          done("渲染失败，请检查图形加速设置。");
        }
      };
      src.onended = () => done();
      document.addEventListener("visibilitychange", hide);
      signal.addEventListener("abort", cancel, { once: true });
      src.start(start);
      tick();
      hide();
    });
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    renderer?.dispose();
    await ctx.close();
  }
}
