export const ROOM = "星悦广场 · 周末团购专场";
export const reasons = [
  "售后客诉",
  "价格异议",
  "高意向购买",
  "政策咨询",
  "违规风险",
  "播出异常",
  "主动调整",
  "其他",
];
export const scripts = [
  ["团购讲解", "今天 79 元就能抵 100 元，周末到店也能用哦！"],
  ["核销说明", "到店结账时打开团购订单，向店员出示核销码就可以啦。"],
  ["团购讲解", "这张 100 元代金券，直播间只要 79 元，点开下方链接就能看到适用门店。"],
  ["互动暖场", "欢迎新进来的朋友们！想去星悦广场的哪家店？在公屏上告诉我吧。"],
  ["使用规则", "大家下单前记得看看适用门店和有效期，部分特价商品不参加活动哦。"],
] as const;
export const quick = [
  [
    "四种手势连播",
    "大家好，欢迎来到星悦广场！今天这张一百元代金券，直播间只要七十九元。结账时打开团购订单，给店员扫一扫就能用。谢谢大家的支持，给你们比个心！",
  ],
  ["欢迎进场", scripts[3][1]],
  ["强调优惠", scripts[0][1]],
  ["核销提醒", scripts[1][1]],
  ["引导下单", scripts[2][1]],
] as const;
export const examples = [
  ["橘子汽水", "昨天买的券到店说不能用，怎么退款？", "售后客诉"],
  ["小鹿同学", "一次买 10 张能再便宜点吗？现在就拍！", "高意向购买"],
  ["阿杰在路上", "为什么店里才卖 69，这里要 79？", "价格异议"],
  ["风吹麦浪", "周六周日也能用吗？", "使用规则", "周六周日也可以用哦，特殊日期请看券面说明。"],
  ["兔子不吃糖", "买完以后在哪里看核销码呀？", "核销咨询", scripts[1][1]],
  ["拿铁少冰", "有效期是多久？", "使用规则", "下单后 30 天内有效，具体日期请看订单。"],
  ["云海", "需要提前预约吗？", "常规咨询", "本次活动无需预约，到店前记得查看营业时间。"],
  ["今天吃点啥", "参与活动的门店在哪里看？", "门店咨询", "点开团购详情，进入适用门店列表查看。"],
] as const;
export const scenarios = [
  "售后客诉",
  "高意向购买",
  "价格异议",
  "违规风险",
  "常规咨询",
  "冷场暖场",
  "模型超时",
  "画面卡帧",
  "推流中断",
] as const;
export type Scenario = (typeof scenarios)[number];
export type Kind =
  | "人工接管"
  | "口播插播"
  | "主播动作"
  | "导演指令"
  | "自动兜底"
  | "异常触发"
  | "风险提醒"
  | "常规问答"
  | "恢复托管"
  | "画面恢复"
  | "开始试播"
  | "结束试播";
export interface Entry {
  at: number;
  kind: Kind;
  phase: string;
  reason: string;
  detail: string;
  source?: string;
  manual?: boolean;
  failure?: boolean;
  note?: string;
  seed?: boolean;
  caseId?: string;
}
export interface Message {
  id: number;
  user: string;
  avatar: number;
  text: string;
  tag: string;
  at: number;
  status: "待介入" | "AI 已回复" | "人工处理";
  reply?: string;
}
export interface Session {
  start: number;
  end?: number;
  idleMs: number;
  seeded: boolean;
  // For recorded presenters the player advances the script on the media's ended event.
  presenterIndex?: number;
  inputOnly?: boolean;
  queue: Message[];
  events: Entry[];
  manual?: { reason: string };
  line?: { phase: string; text: string; until: number; clipUrl?: string; live?: boolean; repeat?: boolean };
  restrained?: boolean;
  motion?: { pose: string; until: number };
  fault?: { name: string; until: number; caseId: string };
}
export const pad = (n: number) => String(n).padStart(2, "0");
export function duration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(pad).join(":");
}
export function clock(at: number, date = false) {
  const t = new Date(at);
  return (
    (date ? `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ` : "") +
    [t.getHours(), t.getMinutes(), t.getSeconds()].map(pad).join(":")
  );
}
export function stats(s: Session, now: number) {
  const ms = Math.max(0, (s.end ?? now) - s.start - s.idleMs);
  const count = s.events.filter((e) => e.manual).length;
  const fallback = s.events.filter((e) => e.kind === "自动兜底").length;
  return { ms, count, fallback, rate: ms < 1000 ? "—" : ((count * 3600000) / ms).toFixed(1) };
}
export function current(s: Session, now: number) {
  if (s.end) return { phase: "试播已结束", text: "本场记录已保存，可在试播复盘中查看。" };
  if (s.line && (s.line.live || s.line.until > now)) return s.line;
  if (s.manual) return { phase: "等待人工口播", text: "数字人已暂停自动讲解，请在口播区输入回复。" };
  if (s.inputOnly) return { phase: "等待输入", text: "在口播区输入文字，按回车让小映开口。" };
  const slot = s.presenterIndex ?? Math.max(0, Math.floor((now - s.start - s.idleMs) / 12000));
  const [phase, text] = scripts[slot % scripts.length] ?? scripts[0];
  return { phase, text };
}
export function createSession(now: number, seeded = false): Session {
  const start = now - (seeded ? 1920000 : 0);
  const first: Entry = {
    at: start,
    kind: "开始试播",
    phase: "开场",
    reason: "商场团购",
    detail: "开启数字人自动托管",
  };
  if (!seeded) return { start, seeded, idleMs: 0, queue: [], events: [first] };
  const queue = examples.map(
    ([user, text, tag, reply], i): Message => ({
      id: i + 1,
      user,
      text,
      tag,
      reply,
      avatar: i < 6 ? i : i + 1,
      at: now - [8, 23, 41, 57, 73, 98, 117, 132][i] * 1000,
      status: reply ? "AI 已回复" : "待介入",
    }),
  );
  const events: Entry[] = [first];
  function add(
    secondsAgo: number,
    kind: Kind,
    phase: string,
    reason: string,
    detail: string,
    extra?: Partial<Entry>,
  ) {
    events.push({ at: now - secondsAgo * 1000, kind, phase, reason, detail, ...extra });
  }
  add(1600, "异常触发", "互动暖场", "冷场", "连续 45 秒无新互动");
  add(1599, "自动兜底", "互动暖场", "冷场", "播放欢迎话术，引导观众留言");
  add(1260, "人工接管", "团购讲解", "高意向购买", "确认企业团购需求，转专人跟进", {
    manual: true,
    source: "采购 30 份有团购价吗？",
  });
  add(1210, "恢复托管", "团购讲解", "高意向购买", "继续讲解代金券");
  add(804, "异常触发", "常规问答", "模型超时", "等待回复超过 5 秒", {
    failure: true,
    caseId: "超时示例",
    source: "券可以叠加使用吗？",
  });
  add(803, "自动兜底", "常规问答", "模型超时", "切换至核销规则模板", { caseId: "超时示例" });
  add(312, "人工接管", "核销说明", "政策咨询", "核对节假日适用范围", {
    manual: true,
    source: "节假日暂停核销怎么办？",
    note: "补充节假日说明",
  });
  add(235, "恢复托管", "团购讲解", "政策咨询", "数字人继续讲解");
  for (const m of [...queue].reverse()) events.push(messageEvent(m, "弹幕互动"));
  return { start, seeded, idleMs: 0, queue, events: events.map((e) => ({ ...e, seed: true })) };
}
function messageEvent(m: Message, phase: string): Entry {
  return {
    at: m.at,
    phase,
    caseId: "弹幕" + m.id,
    kind: m.reply ? "常规问答" : "风险提醒",
    reason: m.tag,
    source: m.user + " · " + m.text,
    detail: m.reply || "暂停自动回复，转入待介入队列",
    failure: ["售后客诉", "价格异议", "违规风险"].includes(m.tag),
  };
}
export function priority(m: Message) {
  if (m.status !== "待介入") return 5;
  const rank = ["违规风险", "售后客诉", "高意向购买", "价格异议"].indexOf(m.tag);
  return rank < 0 ? 4 : rank;
}
export function change(s: Session, event: Entry, patch?: Partial<Session>): Session {
  if (s.end) return s;
  return { ...s, ...patch, events: [...s.events, event] };
}
export function take(s: Session, at: number, reason: string, note: string, m?: Message) {
  if (s.manual || s.end) return s;
  return change(
    s,
    {
      at,
      kind: "人工接管",
      reason,
      note,
      manual: true,
      caseId: m && "弹幕" + m.id,
      phase: current(s, at).phase,
      detail: "暂停自动讲解，切换为人工口播",
      source: m && m.user + " · " + m.text,
    },
    { manual: { reason }, line: undefined, motion: undefined },
  );
}
export function resume(s: Session, at: number) {
  if (!s.manual) return s;
  return change(
    s,
    { at, kind: "恢复托管", reason: s.manual.reason, phase: "人工口播", detail: "数字人继续自动讲解" },
    { manual: undefined, line: undefined },
  );
}
export function cue(
  s: Session,
  at: number,
  kind: "口播插播" | "导演指令" | "主播动作",
  input: string,
  output = input,
  target?: number,
) {
  if (!input.trim() || s.end) return s;
  const action = kind === "主播动作";

  const m = !action && s.queue.find((item) => item.id === target && item.status === "待介入");
  const phase = s.manual ? "人工口播" : current(s, at).phase;
  return change(
    s,
    {
      at,
      kind,
      phase,
      reason: s.manual?.reason ?? kind,
      detail: output,
      manual: !s.manual,
      caseId: m ? "弹幕" + m.id : undefined,
      source: m ? m.user + " · " + m.text : kind === "导演指令" ? input : undefined,
    },
    action
      ? { motion: { pose: input, until: at + 3700 } }
      : {
          line: {
            text: output,
            phase: s.manual ? "人工口播" : kind,
            until: at + Math.max(10000, output.length * 320),
          },
          queue: m
            ? s.queue.map((item) =>
                item.id === target ? { ...item, reply: output, status: "人工处理" } : item,
              )
            : s.queue,
        },
  );
}
// For live speech use a negative start timestamp as a unique cue ID. Only completion or explicit cancellation ends it.
export function speakLine(s: Session, at: number, text: string, target?: number, repeat = false) {
  if (!text.trim() || s.end || s.fault) return s;
  const result = cue(s, at, "口播插播", text, text, target);
  return { ...result, line: { ...result.line!, live: true, repeat, until: Math.min(-at - 1, (s.line?.until ?? 0) - 1) } };
}
export function simulate(s: Session, at: number, name: Scenario) {
  if (s.end) return s;
  const phase = current(s, at).phase;
  const pos = scenarios.indexOf(name);
  if (pos < 5) {
    const [user, text, , reply] =
      pos === 3 ? ["小满", "能保证是全网最低价吗？"] : examples[pos === 4 ? 3 : pos];
    const answer = s.manual || s.inputOnly || s.line?.live ? undefined : reply;
    const m: Message = {
      id: s.queue.length + 1,
      avatar: pos === 3 ? 8 : pos === 4 ? 3 : pos,
      user,
      text,
      tag: name,
      reply: answer,
      at,
      status: answer ? "AI 已回复" : "待介入",
    };
    return change(s, messageEvent(m, phase), {
      queue: [m, ...s.queue],
      line: answer ? { phase: "常规问答", text: answer, until: at + 10000 } : s.line,
    });
  }
  const video = pos >= 7;
  if ((video && s.fault) || (!video && (s.manual || s.inputOnly || s.line?.live))) return s;
  const detail = ["连续 45 秒没有新互动", "等待模型回复超过 5 秒", "视频帧停止更新", "推流连接断开"][pos - 5];
  const fallback = [
    "欢迎新来的朋友，想了解哪些团购福利呢？",
    "具体可用门店请看券面说明，我再帮大家确认一下。",
    "保留最后一帧，6.5 秒后重新加载",
    "切换至备用画面，正在重新连接",
  ][pos - 5];
  const caseId = "异常" + s.events.length;
  const next = change(s, { at, caseId, kind: "异常触发", phase, reason: name, detail, failure: pos !== 5 });
  return change(
    next,
    { at, caseId, kind: "自动兜底", phase, reason: name, detail: fallback },
    video
      ? { fault: { name, caseId, until: at + 6500 } }
      : { line: { phase: name === "模型超时" ? "模板回复" : "互动暖场", text: fallback, until: at + 10000 } },
  );
}
export function recover(s: Session, at: number) {
  if (!s.fault || s.fault.until > at) return s;
  return change(
    s,
    {
      at,
      caseId: s.fault.caseId,
      kind: "画面恢复",
      phase: current(s, at).phase,
      reason: s.fault.name,
      detail: "重新连接成功，恢复预览",
    },
    { fault: undefined },
  );
}
export function finish(s: Session, at: number) {
  return change(
    s,
    { at, kind: "结束试播", phase: current(s, at).phase, reason: "手动结束", detail: "保存本场试播记录" },
    { end: at, manual: undefined, line: undefined, motion: undefined, fault: undefined },
  );
}
export function csv(s: Session, now: number, failures = false) {
  const { ms, count, rate, fallback } = stats(s, now);
  const related = new Map<string, Entry[]>();
  for (const e of s.events) {
    if (!e.caseId) continue;
    const group = related.get(e.caseId) ?? [];
    group.push(e);
    related.set(e.caseId, group);
  }
  function outcome(e: Entry) {
    if (!e.caseId || !e.failure) return "";
    return (
      related
        .get(e.caseId)
        ?.filter((item) => item !== e && item.at >= e.at)
        .map(
          (item) =>
            clock(item.at) +
            " " +
            item.kind +
            " · " +
            item.detail +
            (item.note ? "（" + item.note + "）" : ""),
        )
        .join(" / ") || "暂无后续记录"
    );
  }
  const rows = [
    [
      "场次",
      "来源",
      "开始时间",
      "统计截止",
      "试播时长",
      "试播小时数",
      "试播毫秒",
      "人工介入总次数",
      "每小时介入次数",
      "自动兜底总次数",
      "事件时间",
      "事件类型",
      "适用环节",
      "原因标签",
      "触发内容",
      "处理记录",
      "计入介入",
      "失败样例",
      "复盘备注",
      "关联编号",
      "失败样例后续处理",
    ],
    ...s.events
      .filter((e) => !failures || e.failure)
      .map((e) => [
        ROOM,
        e.seed ? "模拟·预置样例" : "模拟·交互演练",
        clock(s.start, true),
        clock(s.end ?? now, true),
        duration(ms),
        (ms / 3600000).toFixed(8),
        ms,
        count,
        rate,
        fallback,
        clock(e.at, true),
        e.kind,
        e.phase,
        e.reason,
        e.source ?? "",
        e.detail,
        e.manual ? 1 : 0,
        e.failure ? "是" : "否",
        e.note ?? "",
        e.caseId ?? "",
        outcome(e),
      ]),
  ];
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((v) => {
            const str = String(v);
            const safe = /^\s*[=+@-]/.test(str) ? "'" + str : str;
            return '"' + safe.replace(/"/g, '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}
