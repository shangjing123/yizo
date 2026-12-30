import test from "node:test";
import assert from "node:assert/strict";
import { phrases, trajectory, viseme } from "../articulation.ts";
import { createSession, current, finish, simulate, speakLine, take } from "../model.ts";

test("首句不等整段合成，金额、时间和英文词不截断", () => {
  const input = "给刚才问停车的朋友补充一下，周末18:30前进场消费满¥79.90元，Apple专柜也可以。";
  const text = phrases(input);
  assert.equal(text.join(""), input);
  assert.ok(text.length >= 2);
  for (const word of ["18:30", "¥79.90元", "Apple"]) assert.ok(text.some((part) => part.includes(word)));
  assert.equal(phrases("好".repeat(200)).join("").length, 200);
});
test("音素分开控制开度和圆唇，静音与停顿闭嘴", () => {
  assert.equal(viseme("ㄅ").open, 0);
  assert.ok(viseme("ㄨ").round > 0);
  assert.ok(viseme("ㄧ").round < 0);
  const samples = new Float32Array(12000);
  samples.fill(0.17, 0, 8100);
  const at = trajectory("ㄇㄚ4", [3600, 6800, 12000], samples, 24000);
  assert.equal(at(0).open, 0);
  assert.ok(at(0.15).open > 0.75);
  assert.equal(at(0.46).open, 0);
  assert.equal(at(0.51).open, 0);
});
test("实时稿件以播完为准，接管后立即停止，输入模式等待下一句", () => {
  const idle = { ...createSession(1000), inputOnly: true };
  assert.equal(current(idle, 3100).phase, "等待输入");
  const first = speakLine(idle, 5000, "你好");
  assert.equal(current(first, 30000).text, "你好");
  assert.equal(simulate(first, 5001, "常规咨询").line?.text, "你好");
  const second = speakLine(first, 5050, "再见");
  assert.equal(current(second, 5070).text, "再见");
  assert.equal(take(second, 5100, "主动调整", "").line, undefined);
  assert.equal(finish(second, 5200).line, undefined);
  assert.equal(speakLine(second, 5100, " "), second);
});
