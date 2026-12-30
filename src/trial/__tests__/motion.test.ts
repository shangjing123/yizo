import assert from "node:assert/strict";
import test from "node:test";
import { actions, arms, director, gestureFor, speechPower, type Vec } from "../bodyMotion.ts";
import { createSession, cue, speakLine, take } from "../model.ts";

test("欢迎、感谢、百元券和讲解使用不同的动作，避免给其他面额的券配错道具", () => {
  assert.equal(gestureFor("欢迎各位来到直播间！"), "wave");
  assert.equal(gestureFor("非常感谢大家的支持。"), "heart");
  assert.equal(gestureFor("今天79元抵100元。"), "offer");
  assert.equal(gestureFor("给大家看一下这张一百元的代金券。"), "offer");
  assert.equal(gestureFor("这张团购券面值两百元"), "explain");
  assert.equal(gestureFor("这张团购券是50元的"), "explain");
  assert.equal(gestureFor("下单前记得看适用门店"), "explain");
});
test("按音频时间读取强度，静音和轨道外归零", () => {
  const pcm = new Float32Array(24000);
  pcm.fill(0.08, 960, 1920);
  pcm.fill(0.22, 1920, 2880);
  const level = speechPower(pcm, 24000);
  assert.equal(level(-1), 0);
  assert.equal(level(0.03), 0);
  assert.ok(level(0.05) > 0.35 && level(0.05) < level(0.09));
  assert.equal(level(0.13), 0);
  assert.equal(level(1), 0);
});
const dist = (a: Vec, b: Vec) => Math.hypot(...a.map((v, i) => v - b[i]));
const talk = (time: number) => ({ time, text: "大家好，欢迎来到星悦广场！", power: 0.56, duration: 6 });
test("手势切换时先收回手臂，每帧保持两侧上臂和前臂的骨长", () => {
  const act = director();
  let prev = act(0, undefined);
  for (const [i, [pose, gesture]] of actions.entries()) {
    for (let frame = 1; frame <= 90; frame++) {
      const t = 3 * i + frame / 30;
      const p = act(t, talk(t), { pose, until: i * 3000 + 3000 });
      if (p.gesture !== prev.gesture) assert.equal(prev.lift, 0);
      assert.ok(Math.abs(p.lift - prev.lift) < 0.12);
      for (const h of arms(p)) {
        assert.ok(Math.abs(dist(h.shoulder, h.elbow) - 520) < 0.001);
        assert.ok(Math.abs(dist(h.elbow, h.wrist) - 462) < 0.001);
      }
      prev = p;
    }
    assert.equal(prev.gesture, gesture);
    assert.equal(prev.lift, 1);
  }
});
test("停播后收手且保留呼吸，自动手势关闭后仍可手动介入", () => {
  const act = director();
  for (let i = 0; i < 30; i++) act(i / 30, talk(i / 30));
  assert.equal(act(1, talk(1)).lift, 1);
  for (let i = 31; i < 69; i++) act(i / 30, undefined);
  const idle = act(2.3, undefined);
  assert.equal(idle.lift, 0);
  assert.notEqual(idle.breath, act(2.4, undefined).breath);
  for (let i = 73; i < 105; i++) assert.equal(act(i / 30, talk(i / 30), undefined, true).lift, 0);
  for (let i = 105; i < 142; i++) act(i / 30, talk(i / 30), { pose: "比心感谢", until: 6000 }, true);
  const override = act(4.8, talk(4.8), { pose: "比心感谢", until: 6000 }, true);
  assert.equal(override.gesture, "heart");
  assert.equal(override.lift, 1);
});
test("手势与口播互不打断，人工接管同时清空两者", () => {
  const speaking = speakLine(createSession(1), 500, "刚才问门店的朋友请看这里。");
  const pose = cue(speaking, 620, "主播动作", "摊手讲解");
  assert.equal(pose.line, speaking.line);
  const next = speakLine(pose, 800, "结账时打开订单就可以了。");
  assert.equal(next.motion, pose.motion);
  const manual = take(next, 1100, "客诉处理", "");
  assert.equal(manual.line, undefined);
  assert.equal(manual.motion, undefined);
});

test("商品场景降低手势频率且不展示固定面值道具", () => {
  const move = director();
  const poses = Array.from({length: 30*30}, (_,i) => {
    const t=i/30;
    return move(t,{...talk(t),text:"今天这张团购券，二十五块八。"},undefined,false,true);
  });
  assert.ok(poses.every(p=>p.gesture==="explain"));
  const fraction=poses.filter(p=>p.lift>.5).length/poses.length;
  assert.ok(fraction>.06 && fraction<.25);
});
