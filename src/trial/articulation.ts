// The live model returns one end sample per symbol. Resolve coarticulation before playback
// so animation is always sampled on the audio clock, even if a display frame is dropped.
export type Mouth = { open: number; round: number };
export const rest: Mouth = { open: 0, round: 0 };
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const shape = (open: number, round = 0): Mouth => ({ open, round });
export function blend(a: Mouth, b: Mouth, amount: number): Mouth {
  const f = clamp(amount);
  return shape(a.open + (b.open - a.open) * f, a.round + (b.round - a.round) * f);
}
export function viseme(symbol: string, tail = false): Mouth {
  if (!symbol || /[ㄅㄆㄇbpm]/.test(symbol)) return rest;
  if (/[ㄈfv]/.test(symbol)) return shape(0.16, -0.17);
  if (/[ㄨㄩ云中用瓮文uwʊ]/.test(symbol)) return shape(0.395, 0.97);
  if (/[ㄛㄡ我又Oɔo]/.test(symbol)) return shape(tail ? 0.45 : 0.67, 0.91);
  if (/[要ㄠ]/.test(symbol)) return tail ? shape(0.47, 0.76) : shape(0.83, 0.08);
  if (/[ㄞ外I]/.test(symbol)) return tail ? shape(0.39, -0.5) : shape(0.85);
  if (/[ㄚㄤㄢ压阳万王穵ɑæa]/.test(symbol)) return shape(tail ? 0.69 : 0.97, 0.05);
  if (/[ㄧ阴应ㄭ十iɪ]/.test(symbol)) return shape(0.35, -0.69);
  if (/[ㄟㄝ言为Aeɛ]/.test(symbol)) return shape(0.53, -0.42);
  if (/[月元]/.test(symbol)) return tail ? shape(0.53, -0.05) : shape(0.55, 0.62);
  if (/[ㄜㄣㄥㄦəɜʌ]/.test(symbol)) return shape(0.59, 0.02);
  if (/[ㄓㄔㄕㄖʃɹ]/.test(symbol)) return shape(0.34, 0.42);
  if (/[ㄒㄐㄑㄗㄘㄙszʦʨ]/.test(symbol)) return shape(0.23, -0.46);
  if (/[ㄍㄎㄏgkh]/.test(symbol)) return shape(0.47, -0.04);
  if (/[ㄉㄊㄋㄌdtnl]/.test(symbol)) return shape(0.3, -0.21);
  return shape(0.4, -0.08);
}

export function trajectory(phones: string, ends: number[], voice: Float32Array, rate: number) {
  if (phones.length !== ends.length || !ends.length || rate <= 0) throw Error("无效的口型时间轴");
  const poses: Mouth[] = [];
  let last = "";
  for (const phone of phones) {
    if (/^[1-5]$/.test(phone)) poses.push(viseme(last, true));
    else if (/[ˈˌː/ ]/.test(phone)) poses.push(blend(poses.at(-1) ?? rest, rest, 0.28));
    else if (/[$.,:;!?"()…—]/.test(phone)) poses.push(rest);
    else {
      last = phone;
      poses.push(viseme(phone));
    }
  }
  // Sample 100 Hz control points. The lips anticipate a phoneme, and settle on quiet tails.
  const stride = Math.round(rate / 100);
  const raw: Mouth[] = [];
  for (let i = 0, j = 0; i < voice.length; i += stride) {
    while (j < ends.length - 1 && ends[j] < i + rate * 0.057) j++;
    let sum = 0;
    const a = Math.max(0, i - stride * 2),
      b = Math.min(voice.length, i + stride * 5);
    for (let k = a; k < b; k++) sum += voice[k] * voice[k];
    const rms = Math.sqrt(sum / (b - a));
    const gate = clamp((rms - 0.001) / 0.014);
    const pose = poses[j];
    const amount = 0.79 + 0.21 * clamp(rms / 0.069);
    raw.push(shape(pose.open * amount * gate, pose.round * gate));
  }
  const frames = raw.map((pose, i) => {
    let o = 0,
      r = 0;
    for (let d = -4; d <= 4; d++) {
      const w = (5 - Math.abs(d)) / 25;
      const p = raw[i + d] ?? rest;
      o += p.open * w;
      r += p.round * w;
    }
    // Preserve lip contact for bilabial stops and nasals.
    return shape(pose.open === 0 ? o * 0.39 : o, r);
  });
  return (seconds: number) => {
    const t = seconds * 100,
      i = Math.floor(t);
    return t < 0 || i >= frames.length ? rest : blend(frames[i], frames[i + 1] ?? rest, t - i);
  };
}

// Keep decimals, English words and prices together. Bound the first inference to one short phrase.
export function phrases(input: string) {
  const words = input.match(/(?:[¥￥]?\d+(?:[.:,]\d+)*[%元]?|[a-zA-Z]+(?:'[a-zA-Z]+)?|.)/gsu) ?? [];
  const result: string[] = [];
  let line = "";
  const emit = () => {
    if (line.trim()) result.push(line.trim());
    line = "";
  };
  for (const word of words) {
    if (
      line.length >= 7 &&
      line.length + word.length > (result.length ? 24 : 16) &&
      /[\p{L}\p{N}]/u.test(word)
    )
      emit();
    if (line.length + word.length > 48) emit();
    for (const letter of word) {
      if (line.length + letter.length > 48) emit();
      line += letter;
    }
    if (
      (/[。！？!?;；\n]/.test(word) || (line.length >= 7 && /^(?:,|，|、|：)$/.test(word))) &&
      /[\p{L}\p{N}]/u.test(line)
    )
      emit();
  }
  if (result.length && !/[\p{L}\p{N}]/u.test(line) && result.at(-1)!.length + line.length <= 48)
    result[result.length - 1] += line.trim();
  else emit();
  return result;
}
