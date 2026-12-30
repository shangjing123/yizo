import test from "node:test";
import assert from "node:assert/strict";
import { rundown, pauseBetween, MAX_SCRIPT } from "../rundown.ts";
import { phrases } from "../articulation.ts";
import { createSession, current, speakLine, take } from "../model.ts";

test("长稿播过三分钟不会超时，切稿及人工接管能终止循环", () => {
  const s = createSession(1);
  const body = "欢迎您来店体验。".repeat(2500);
  assert.equal(body.length, MAX_SCRIPT);
  const line = speakLine(s, 5000, body, undefined, true);
  assert.equal(current(line, 5000 + 25 * 3600000).text, body);
  assert.equal(line.line?.repeat, true);
  const next = speakLine(line, 5000, "更正");
  assert.notEqual(line.line?.until, next.line?.until);
  assert.equal(take(line, 10000, "主动调整", "").line, undefined);
});
test("完整长稿按原顺序遍历，循环从第一句重开", () => {
  const body = "欢迎您来店体验。".repeat(2500);
  const lines = phrases(body);
  assert.equal([...rundown(lines, false)].map((q) => q.text).join(""), body);
  assert.ok(lines.every((q) => q.length <= 48));
  const stream = rundown(["一", "二"], true);
  for (let i = 0; i < 100001; i++) {
    const q = stream.next().value!;
    assert.equal(q.round, 1 + Math.floor(i / 2));
    assert.equal(q.index, (i % 2) + 1);
  }
  assert.ok(pauseBetween("好。", 1) > pauseBetween("好。", 2));
  assert.ok(rundown([], true).next().done);
});
