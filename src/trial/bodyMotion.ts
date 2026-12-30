// Coordinates in the presenter's 941 x 1672 registration. Z points at the camera.
export type Vec = [number, number, number];
export type Gesture = "wave" | "heart" | "offer" | "explain";
export const actions = [
  ["挥手欢迎", "wave"],
  ["比心感谢", "heart"],
  ["展示团购券", "offer"],
  ["摊手讲解", "explain"],
] as const;

export interface Beat {
  text: string;
  time: number;
  duration: number;
  power: number;
}
export interface Posture {
  gesture: Gesture;
  lift: number;
  age: number;
  sway: number;
  breath: number;
  turn: number;
  lean: number;
  nod: number;
  tilt: number;
  stress: number;
  accent: number;
  clock: number;
  shoulders: [number, number];
}

export function gestureFor(text: string): Gesture {
  if (/谢谢|感谢|比心|辛苦|爱你|多谢/.test(text)) return "heart";
  if (
    /你好|嗨|哈喽|欢迎|早上好|大家好|晚上好|上午好|下午好|中午好|晚安|再见|拜拜|挥手|hello|goodbye|^hi\b/i.test(
      text,
    )
  )
    return "wave";
  // The demo prop has a fixed ¥100 face value. Do not promise a different product with it.
  if (
    /(?:^|[^\d十百千万零一二三四五六七八九两壹])(?:100|一百|壹佰|百)\s*元|(?:七十九|79)\s*元.{0,4}抵\s*(?:100|一百)(?![\d十])/.test(
      text,
    ) ||
    (/代金券|团购券|这张券|展示.*券/.test(text) && !/[零一二三四五六七八九十百千两\d]\s*元/.test(text))
  )
    return "offer";
  return "explain";
}
export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};
const smooth = (x: number, to: number, dt: number, lag: number) => x + (to - x) * (1 - Math.exp(-dt / lag));
const ramp: Record<Gesture, number> = { wave: 0.72, offer: 0.72, heart: 0.78, explain: 0.62 };

// Ease into and out of each gesture. A new hand configuration can only take over once both
// wrists have left the crop. The old action may reverse safely during rapid operator cuts.
export function director() {
  let mode: Gesture = "explain",
    since = 0,
    travel = 0,
    prev = -1;
  let stress = 0,
    drive = 0,
    nod = 0,
    lean = 0,
    accent = 0;
  let priority = "";
  let recent = "",
    lastStart = -10,
    wasTalking = -10,
    restUntil = -10;
  let planned: Gesture = "explain";
  return (
    clock: number,
    beat: Beat | undefined,
    command?: { pose: string; until: number },
    restrained = false,
    retail = false,
  ): Posture => {
    const dt = prev < 0 ? 0 : Math.max(0, Math.min(0.075, clock - prev));
    prev = clock;
    const name = command?.pose ?? "";
    const token = name + (command?.until ?? "");
    if (token !== priority) {
      priority = token;
      if (name && actions.find((a) => a[0] === name)?.[1] === mode) since = clock;
    }
    const override = actions.find((a) => a[0] === name)?.[1];
    // Keep the fixed 100-yuan prop outside custom offer scenes.
    const manual=retail && override==="offer" ? "explain" : override;
    if (beat) {
      if (recent !== beat.text || clock - wasTalking > 0.32) {
        const want = retail ? "explain" : gestureFor(beat.text);
        // Keep a reveal through a following clause, and avoid greeting on every sentence.
        const fresh = clock - wasTalking > 0.4;
        const held = clock - lastStart;
        if (fresh || (want !== planned && held > (want === "explain" ? 2.55 : 1.15))) {
          planned = want;
          lastStart = clock;
          if (fresh || want !== "explain") restUntil = clock;
        }
        recent = beat.text;
      }
      wasTalking = clock;
    }
    const speaking = !!beat || clock - wasTalking < 0.16;
    // Allow a very short greeting or thanks to complete one small gesture.
    const followThrough =
      clock - wasTalking < 0.55 && clock - lastStart < 1.22 && (planned === "wave" || planned === "heart");
    const soft = restrained ? 0.45 : retail ? 0.73 : 1;
    const energy = beat ? clamp(beat.power) : 0;
    drive = smooth(drive, speaking ? 1 : 0, dt, speaking ? 0.19 : 0.35);
    stress = smooth(stress, energy, dt, energy > stress ? 0.095 : 0.22);
    const onset = beat ? Math.exp(-Math.pow((beat.time - 0.33) / 0.21, 2)) : 0;
    const release = beat ? Math.exp(-Math.pow((beat.duration - beat.time - 0.24) / 0.19, 2)) : 0;
    accent = smooth(accent, 0.62 * onset + 0.35 * release + 0.8 * stress, dt, 0.093);
    nod = smooth(
      nod,
      soft * (onset * 6 + release * 4 + stress * 3 + drive * Math.sin(4.2 * clock) * 2.5),
      dt,
      0.115,
    );
    lean = smooth(lean, soft * (drive * 0.54 + stress * 0.48 + onset * 0.18), dt, 0.27);
    // End a greeting once. In a long explanation, pause between clusters of hand beats.
    const held = clock - lastStart;
    const finished = (planned === "wave" && held > 2.6) || (planned === "heart" && held > 3.9);
    const automatic = (speaking || followThrough) && !restrained && !finished && clock >= restUntil;
    // Keep steady eye contact between restrained emphasis beats. The audio clock still drives nods.
    const emphasis = !retail || ((clock + .42*Math.sin(clock*.51)) % 15.5) < 2.45;
    let target: Gesture | undefined = manual ?? (automatic && emphasis ? (retail ? "explain" : planned) : undefined);
    if (!manual && target === mode && mode === "explain" && travel > 0 && clock - since > 5.3) {
      restUntil = clock + 1.54;
      target = undefined;
    }
    if (!manual && !beat && clock - wasTalking > 0.3) recent = "";
    if (travel === 0 && target) {
      mode = target;
      since = clock;
    }

    if (target === mode) travel = clamp(travel + dt / ramp[mode]);
    else travel = clamp(travel - dt / (ramp[mode] * 0.92));
    // Smooth head and shoulders separately; breathing continues through silence.
    const lift = ease(travel);
    const breath = 3.5 * Math.sin(clock * 1.51) + 1.35 * Math.sin(clock * 2.64 + 0.4);
    const sway =
      soft * (0.65 + 0.35 * drive) * (12 * Math.sin(clock * 1.02) + 4.6 * Math.sin(clock * 1.75 + 0.28));
    const turn =
      soft *
      (0.024 * Math.sin(clock * 1.18 - 0.5) +
        0.019 * drive * Math.sin(clock * 1.92) +
        0.033 * lift * (mode === "wave" ? -1 : mode === "heart" ? 0.48 : 0.25));
    const tilt =
      soft *
      (0.016 * Math.sin(clock * 1.41) +
        drive * 0.017 * Math.sin(clock * 2.35 + 0.2) +
        lift * (mode === "wave" ? 0.037 : mode === "heart" ? -0.035 : 0));
    const shoulders: [number, number] = [-1, 1].map(
      (side) =>
        -breath -
        2 * stress +
        side * sway * 0.18 -
        lift * (mode === "wave" && side < 0 ? 20 : mode === "heart" ? 11 : mode === "offer" ? 8 : 5),
    ) as [number, number];
    return {
      gesture: mode,
      lift,
      age: clock - since,
      clock,
      breath,
      sway,
      turn,
      lean,
      nod,
      tilt,
      accent,
      stress,
      shoulders,
    };
  };
}

export interface Hand {
  wrist: Vec;
  elbow: Vec;
  shoulder: Vec;
  side: number;
  pitch: number;
  yaw: number;
  roll: number;
  scale: number;
  extend: number;
}
export function arms(p: Posture): [Hand, Hand] {
  const { clock: t, gesture: g, lift: u, accent: a, age, stress } = p;
  const cycle = t * 2.97;
  const wave = g === "wave";
  const twist = (0.035 * Math.sin(t * 2.24) + 0.019 * Math.sin(t * 4.37)) * u;
  const reach = u * (a * 16 + 6 * Math.sin(t * 3.3));
  const sway = p.sway * 0.85;
  const roll = twist + 0.009 * Math.sin(t * 1.8);
  return [-1, 1].map((side, k) => {
    const left = side < 0;
    let lift = wave && !left ? 0 : u;
    const shoulder: Vec = [(left ? 160 : 838) + sway, 814 + p.shoulders[k], 0];
    const x0 = (left ? 132 : 850) + sway;
    const wrist: Vec = [x0, 1760, 0];
    let pitch = 0,
      yaw = 0,
      rot = 0,
      scale = 1;
    let out = 0,
      forward = 0;
    if (g === "offer") {
      scale = 1 + 0.053 * u + 0.075 * stress * u;
      const mid = 486 + sway + 16 * Math.sin(t * 1.87) * u;
      const x = side * 309 * scale;
      rot = roll;
      pitch = -1.52 * (1 - u) + u * (0.067 * Math.sin(t * 2.05) + 0.035 * a);
      yaw = 0.1 * Math.sin(t * 1.82) * u;
      wrist[0] = x0 + ease(u / 0.24) * (mid + x * Math.cos(roll) * Math.cos(yaw) - x0);
      wrist[1] = 1780 - (550 + reach * 0.9 + 13 * Math.sin(cycle)) * u + x * Math.sin(roll);
      out = 33 * u;
      forward = 24 * u;
    } else if (g === "heart") {
      scale = 1.46 + 0.056 * u + 0.07 * u * Math.sin((age - 0.68) * 4.42);
      const x = side * 151 * scale;
      rot = twist + side * 0.57 * (1 - u);
      pitch = -1.44 * (1 - u) + u * 0.1 * Math.cos(t * 2);
      yaw = -side * 0.04 * (1 - u);
      wrist[0] = x0 + ease(u / 0.28) * (489 + sway + x * Math.cos(twist) + side * 87 * (1 - u) - x0);
      wrist[1] = 1770 - u * (738 + reach + 14 * Math.sin(4 * age)) + x * Math.sin(twist);
      out = u * 60;
      forward = u * 54;
    } else if (wave && left) {
      const swing =
        Math.sin(2 * Math.PI * 1.55 * (age - 0.61)) *
        Math.min(1, ease((age - 0.35) / 0.4)) *
        (1 - 0.8 * ease((age - 1.82) / 0.54));
      const arc = Math.sin(u * Math.PI);
      rot = -2.64 * (1 - u) + (0.155 + 0.235 * swing + 0.03 * Math.sin(5 * t)) * u;
      pitch = -0.32 * (1 - u) + 0.11 * swing * u;
      yaw = -0.23 + 0.26 * Math.cos(9.74 * age);
      wrist[0] = x0 + (66 + 39 * swing) * u - 205 * arc;
      wrist[1] = 1755 - (870 + reach + 12 * Math.sin(t * 4.65)) * u;
      scale = 1.43 + 0.06 * u;
      out = 52 * u + 16 * arc;
      forward = u * 72;
    } else if (g === "explain") {
      // Lead with one palm. Let the other hand settle as the speaker's emphasis shifts.
      const rhythm = Math.sin(cycle + side * 1.08 + 0.45 * Math.sin(t * 1.54));
      const lead = left ? 1 : ease((age - 0.24) / 0.54);
      const settle = ease((age - 1.32) / 0.75) * ease((side * Math.sin(1.83 * age + 0.39) - 0.12) / 0.83);
      const progress = u * lead * (1 - 0.46 * settle);
      lift = progress;
      wrist[0] = x0 + progress * (-side * (75 + 23 * rhythm) + 11 * Math.sin(t * 1.6));
      wrist[1] = 1767 - progress * (492 + 47 * rhythm + 38 * a + 10 * Math.sin(cycle * 1.8));
      pitch = -1.23 * (1 - progress) + progress * (0.1 + 0.17 * rhythm);
      yaw = side * (0.18 * rhythm - 0.08) * progress;
      rot = side * (0.65 * (1 - progress) + 0.08 * rhythm + 0.095 * stress);
      scale = 1 + 0.026 * stress;
      out = 22 * progress;
      forward = 21 * progress;
    }
    // Upper-arm and forearm lengths stay fixed. Solve each segment's missing
    // depth from the target wrist position in the camera plane.
    const ex = (left ? 143 : 846) + sway + side * out;
    const ez = forward * 3.6;
    const ey = shoulder[1] + Math.sqrt(520 ** 2 - (ex - shoulder[0]) ** 2 - ez ** 2);
    const dx = wrist[0] - ex,
      dy = wrist[1] - ey;
    const d = Math.hypot(dx, dy);
    const length = 462;
    if (d > length - 0.01) {
      wrist[0] = ex + (dx * (length - 0.01)) / d;
      wrist[1] = ey + (dy * (length - 0.01)) / d;
    }
    wrist[2] = ez + Math.sqrt(Math.max(0, length ** 2 - (wrist[0] - ex) ** 2 - (wrist[1] - ey) ** 2));
    return { shoulder, elbow: [ex, ey, ez] as Vec, wrist, side, pitch, yaw, roll: rot, scale, extend: lift };
  }) as [Hand, Hand];
}

// 40 ms RMS windows, sampled on the audio clock. A soft knee keeps quiet speech readable.
export function speechPower(pcm: Float32Array, rate: number) {
  const step = Math.max(1, Math.round(rate * 0.04));
  const envelope = new Float32Array(Math.ceil(pcm.length / step));
  for (let i = 0; i < envelope.length; i++) {
    let sum = 0;
    const end = Math.min(pcm.length, (i + 1) * step);
    for (let j = i * step; j < end; j++) sum += pcm[j] * pcm[j];
    const rms = Math.sqrt(sum / (end - i * step));
    envelope[i] = rms / (rms + 0.065);
  }
  return (seconds: number) => envelope[Math.floor((seconds * rate) / step)] ?? 0;
}
