import test from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  cue,
  current,
  csv,
  finish,
  priority,
  recover,
  resume,
  scripts,
  simulate,
  stats,
  take,
} from "../model.ts";

const start = Date.parse("2026-12-01T11:00:00Z");

test("口型片按实际播放进度切换，插播和人工接管的优先级更高", () => {
  const demo = { ...createSession(start), presenterIndex: 3 };
  assert.equal(current(demo, start + 24000).text, scripts[3][1]);
  const inserted = cue(demo, start, "口播插播", scripts[0][1]);
  assert.equal(current(inserted, start + 500).text, scripts[0][1]);
  assert.equal(current(inserted, start + 13000).text, scripts[3][1]);
  const held = take(inserted, start + 1000, "售后客诉", "");
  assert.equal(current(held, start + 2000).phase, "等待人工口播");
  assert.equal(current(resume(held, start + 3000), start + 4000).text, scripts[3][1]);
});

test("预置样例有完整日志，从零开始没有历史数据", () => {
  const demo = createSession(start, true);
  assert.equal(
    demo.events.every((e) => e.seed),
    true,
  );
  assert.equal(stats(demo, start).count, 2);
  assert.equal(stats(demo, start).fallback, 2);
  const blank = createSession(start);
  assert.deepEqual(stats(blank, start), { ms: 0, count: 0, rate: "—", fallback: 0 });
  assert.deepEqual(blank.queue, []);
});

test("高风险排在普通弹幕前，只有常规问题自动回复", () => {
  let s = createSession(start);
  for (const tag of ["常规咨询", "售后客诉", "价格异议", "违规风险", "高意向购买"] as const)
    s = simulate(s, start + 100, tag);
  assert.equal(s.queue.filter((m) => !!m.reply).length, 1);
  assert.deepEqual(
    [...s.queue].sort((a, b) => priority(a) - priority(b)).map((m) => m.tag),
    ["违规风险", "售后客诉", "高意向购买", "价格异议", "常规咨询"],
  );
});

test("同一次接管下的回复、切动作和恢复不重复计数", () => {
  let s = simulate(createSession(start), start + 100, "售后客诉");
  const m = s.queue[0];
  s = take(s, start + 200, m.tag, "门店拒绝核销", m);
  assert.equal(take(s, start + 300, "其他", ""), s);
  s = simulate(s, start + 500, "常规咨询");
  assert.equal(s.queue[0].status, "待介入");
  assert.equal(simulate(s, start + 600, "模型超时"), s);
  s = cue(s, start + 800, "主播动作", "挥手欢迎");
  s = cue(s, start + 900, "口播插播", "核对订单", "核对订单", m.id);
  assert.equal(s.queue[1].status, "人工处理");
  assert.equal(current(s, start + 12000).phase, "等待人工口播");
  s = resume(s, start + 15000);
  assert.ok(!s.manual);
  assert.equal(stats(s, start + 1800000).rate, "2.0");
  s = cue(s, start + 1810000, "口播插播", "欢迎");
  const end = finish(s, start + 3600000);
  assert.deepEqual(stats(end, start + 7200000), { ms: 3600000, count: 2, rate: "2.0", fallback: 0 });
  assert.equal(simulate(end, start + 7200100, "售后客诉"), end);
  assert.equal(cue(end, start + 7200200, "口播插播", "新话术"), end);
});

test("自动兜底、卡帧和断流重连有完整事件链，均不算人工介入", () => {
  let s = createSession(start);
  for (const name of ["冷场暖场", "模型超时", "画面卡帧", "推流中断"] as const) {
    const at = start + s.events.length * 10000;
    s = simulate(s, at, name);
    assert.deepEqual(
      s.events.slice(-2).map((e) => e.kind),
      ["异常触发", "自动兜底"],
    );
    if (s.fault) {
      assert.equal(recover(s, at + 6499), s);
      s = recover(s, at + 6500);
      assert.equal(s.events.at(-1)?.kind, "画面恢复");
      assert.equal(s.fault, undefined);
    }
  }
  assert.equal(stats(s, start + 3600000).count, 0);
  assert.equal(stats(s, start + 3600000).fallback, 4);
});

test("CSV 标明模拟来源，正确转义表格公式、换行和逗号，支持失败样例筛选", () => {
  let s = simulate(createSession(start), start + 10, "模型超时");
  s = take(s, start + 30, "其他", '=1+2,"test"\n备注');
  const data = csv(s, start + 1000);
  assert.ok(data.startsWith("\ufeff"));
  assert.match(data, /模拟·交互演练/);
  assert.ok(data.includes(`"'=1+2,""test""\n备注"`));
  const failures = csv(s, start + 1000, true);
  assert.equal(failures.split("\r\n").length, 2);
  assert.match(failures, /异常触发/);
  assert.doesNotMatch(failures, /开始试播/);
});

test("失败样例导出包含对应的人工回复和自动重连结果", () => {
  let s = simulate(createSession(start), start + 500, "售后客诉");
  s = take(s, start + 2000, "售后客诉", "核实门店范围", s.queue[0]);
  s = cue(s, start + 3000, "口播插播", "订单客服", "请联系订单客服", s.queue[0].id);
  s = simulate(s, start + 5000, "画面卡帧");
  s = recover(s, start + 11500);
  const failures = csv(s, start + 15000, true);
  assert.match(failures, /核实门店范围/);
  assert.match(failures, /请联系订单客服/);
  assert.match(failures, /画面恢复/);
  assert.equal(failures.split("\r\n").length, 3);
});
