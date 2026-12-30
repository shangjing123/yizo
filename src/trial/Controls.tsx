import { MAX_SCRIPT, transferDraft, transferredDraft } from "./rundown";
import { actions } from "./bodyMotion";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownWideNarrow,
  Check,
  ChevronDown,
  Clapperboard,
  CornerDownRight,
  Flame,
  Hand,
  MessageSquareText,
  Mic,
  FileVideo,
  Send,
  ShieldAlert,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import { clock, cue, priority, quick, scripts, speakLine, type Message, type Session } from "./model";
import { Avatar } from "./ui";
import { studioVoice, unlockVoice } from "./liveVoice";
import { presenterClip } from "./presenter";

export function Queue({
  s,
  intervene,
  focusId,
}: {
  s: Session;
  intervene: (m: Message) => void;
  focusId: number;
}) {
  const [sort, setSort] = useState(true);
  const [filter, setFilter] = useState(0);
  const [expanded, setExpanded] = useState<number>();
  const list = useRef<HTMLDivElement>(null);
  const pending = s.queue.filter((m) => m.status === "待介入").length;
  const data = s.queue
    .filter((m) => !filter || (m.status === "待介入") === (filter === 1))
    .sort((a, b) => (sort ? priority(a) - priority(b) : 0) || b.at - a.at);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [filter, sort]);
  useEffect(() => {
    if (focusId) {
      setFilter(0);
      requestAnimationFrame(() =>
        document.getElementById("dm" + focusId)?.scrollIntoView({ block: "nearest" }),
      );
    }
  }, [focusId]);
  return (
    <section className="panel queue">
      <div className="panel-head">
        <h2>
          <MessageSquareText />
          弹幕队列
        </h2>
        <button className="text-btn" onClick={() => setSort(!sort)} title="切换优先级和时间排序">
          <ArrowDownWideNarrow size={16} />
          {sort ? "优先级排序" : "最新优先"}
        </button>
      </div>
      <div className="filters">
        {["全部", "待介入", "已处理"].map((label, i) => (
          <button
            key={label}
            aria-pressed={filter === i}
            className={filter === i ? "selected" : ""}
            onClick={() => setFilter(i)}
          >
            {label}
            {i === 1 && <b>{pending}</b>}
          </button>
        ))}
      </div>
      <div className="comments scroll" ref={list}>
        {data.map((m) => {
          const waiting = m.status === "待介入";
          return (
            <div key={m.id} id={"dm" + m.id} className={"comment" + (m.id === focusId ? " flash" : "")}>
              <div className="message-row">
                <Avatar index={m.avatar} />
                <div className="message-main">
                  <div className="msg-meta">
                    <strong>{m.user}</strong>
                    <span className={"tag t" + priority(m)}>
                      {m.tag === "高意向购买" && <Flame size={12} fill="currentColor" />}
                      {["售后客诉", "违规风险"].includes(m.tag) && <ShieldAlert size={12} />}
                      {m.tag}
                    </span>
                    <time>{clock(m.at)}</time>
                  </div>
                  <p>{m.text}</p>
                </div>
                {waiting ? (
                  <button className="intervene" disabled={!!s.end} onClick={() => intervene(m)}>
                    {s.end ? "未处理" : s.manual ? "回复" : "介入"}
                  </button>
                ) : (
                  <button
                    className="reply-toggle"
                    onClick={() => setExpanded(expanded === m.id ? undefined : m.id)}
                    aria-expanded={expanded === m.id}
                  >
                    <Check size={14} />
                    {m.status}
                    <ChevronDown size={13} />
                  </button>
                )}
              </div>
              {expanded === m.id && (
                <p className="answer">
                  <CornerDownRight size={15} />
                  {m.reply}
                </p>
              )}
            </div>
          );
        })}
        {!data.length && (
          <div className="empty">
            {filter === 1
              ? "没有需要人工介入的弹幕"
              : filter === 2
                ? "还没有已处理的弹幕"
                : "点击「模拟事件」添加观众弹幕"}
          </div>
        )}
      </div>
    </section>
  );
}
export function suggested(m?: Message) {
  if (!m) return "";
  const text: Record<string, string> = {
    售后客诉: "抱歉让您白跑一趟。请从订单页联系商家客服，我们会帮您核实门店和退款进度。",
    价格异议: "感谢提醒，我们先核实两种券的适用门店和使用时间，确认后再答复您。",
    高意向购买: "感谢您的支持！多张购买前请先确认单笔核销上限，批量优惠我帮您向门店核实。",
    违规风险: "本场券价和适用范围以团购详情页为准，请按需购买哦。",
    常规咨询: "周末可以使用，特殊日期请以券面规则为准。",
  };
  return text[m.tag] ?? "";
}
type ControlsProps = {
  s: Session;
  target?: Message;
  cancelTarget: () => void;
  update: (s: Session) => void;
  notify: (text: string) => void;
};
export function Controls({ s, target, cancelTarget, update, notify }: ControlsProps) {
  const [tab, setTab] = useState(0);
  const [draft, setDraft] = useState(["", ""]);
  const [menu, setMenu] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [lastText, setLastText] = useState("");
  const [writing, setWriting] = useState(false);
  async function writeCopy() {
    const before = draft[0].trim();
    if (before.length > 200) return notify("AI 写口播仅接收 200 字内要点，长稿可直接播出或送去创作");
    if (!before) return notify("请先在口播框写下商品或活动要点");
    if (
      !window.confirm(
        "将这段文字交给 AI Hub Max 生成口播稿，可能产生模型费用。生成后仅填入输入框，确认继续吗？",
      )
    )
      return;
    setWriting(true);
    try {
      const result = await fetch("/api/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: before }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || "生成失败，请重试");
      if (
        editor.current?.getAttribute("aria-label") === "口播内容" &&
        editor.current?.value.trim() === before
      ) {
        setDraft((old) => [data.text, old[1]]);
        notify("口播稿已填入，请核对价格和规则后再播报");
      } else notify("输入框内容已改变，保留当前文案");
    } catch (error) {
      notify(error instanceof Error ? error.message : "暂时无法生成文案");
    } finally {
      setWriting(false);
    }
  }
  useEffect(() => {
    if (!menu) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menu]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const latest = useRef(s);
  latest.current = s;
  function insertFile(file: File) {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    const abort = (message: string) => {
      URL.revokeObjectURL(url);
      notify(message);
    };
    video.onerror = () => abort("无法打开视频，请选择 MP4 文件");
    video.onloadedmetadata = () => {
      const session = latest.current;
      if (session !== s && (session.end || session.start !== s.start || session.manual !== s.manual)) {
        abort("试播状态已改变，请重新选择视频");
        return;
      }
      if (!Number.isFinite(video.duration) || !video.videoWidth) return abort("请使用含画面的 MP4 文件");
      const at = Date.now();
      const title = "本地成片 · " + file.name;
      const result = cue(session, at, "口播插播", title);
      if (!result.line) return abort("试播已结束");
      result.line = { ...result.line, clipUrl: url, until: at + Math.ceil(video.duration * 1000) + 1800 };
      result.motion = undefined;
      update(result);
      notify("成片已送至预览");
    };
    video.src = url;
  }
  const pick = (v: string) => {
    setDraft(draft.map((t, i) => (i === tab ? v : t)));
    setMenu(false);
    editor.current?.focus();
  };
  useEffect(() => {
    setMenu(false);
    setTab(0);
    const incoming = studioVoice ? transferredDraft("live") : "";
    if (incoming) {
      setDraft([incoming, ""]);
      notify("稿件已送达，请核对后再播报");
      return;
    }
    if (s.manual) {
      setRepeat(false);
      setDraft([suggested(target), ""]);
      requestAnimationFrame(() => {
        editor.current?.focus({ preventScroll: true });
        editor.current?.scrollIntoView({ block: "nearest" });
      });
    } else setDraft(["", ""]);
  }, [s.manual, target?.id]);
  function send(pose?: string) {
    const input = pose ?? draft[tab]?.trim();
    if (!input || s.end) return;
    if (s.fault) return notify("正在重连，请稍后再发送");
    if (pose && s.line?.clipUrl && s.line.until > Date.now()) return notify("本地成片播放期间无法更改动作");
    if (!pose && tab === 0 && (studioVoice || s.inputOnly || !presenterClip(input))) {
      if (input.length > MAX_SCRIPT) return notify("超过 20,000 字，请拆成两稿后再发送");
      if (!/[\p{L}\p{N}]/u.test(input)) return notify("请输入可以朗读的文字或数字");
      unlockVoice();
      setLastText(input);
      update(speakLine(s, Date.now(), input, target?.id, !!(repeat && !s.manual && studioVoice)));
      pick("");
      cancelTarget();
      return;
    }
    const kind = pose ? "主播动作" : tab === 1 ? "导演指令" : "口播插播";
    const intent = [/优惠|团购|价格/, /核销/, /下单|门店/, /暖场|欢迎/, /规则|限制|使用/].findIndex(
      (pattern) => pattern.test(input),
    );
    const answer = tab !== 1 ? input : scripts[Math.max(0, intent)][1];
    update(cue(s, Date.now(), kind, input, answer, target?.id));
    if (!pose) {
      pick("");
      cancelTarget();
    }
    notify(
      pose
        ? "正在执行" + pose
        : tab === 1
          ? intent < 0
            ? "未匹配关键词，使用默认团购话术"
            : "已按关键词匹配演示话术"
          : "口播已送至预览",
    );
  }
  const presets =
    tab === 0
      ? quick
      : [
          ["引导下单", "引导观众查看适用门店"],
          ["讲解核销", "讲解如何到店核销"],
          ["欢迎观众", "欢迎刚进来的朋友"],
          ["强调优惠", "强调 79 元抵 100 元"],
        ];
  return (
    <section className={"panel controls" + (s.inputOnly ? " input-only" : "")}>
      <div className="tabs">
        {[
          [<Mic key="mic" />, s.manual ? "人工口播" : "口播插播"],
          [<Clapperboard key="director" />, "导演指令"],
          [<Hand key="hand" />, "主播动作"],
        ].map(([icon, label], i) => (
          <button
            key={i}
            disabled={!!s.manual && i === 1}
            className={tab === i ? "selected" : ""}
            onClick={() => {
              setMenu(false);
              setTab(i);
            }}
          >
            {icon}
            {label}
          </button>
        ))}
        {studioVoice && (
          <button
            className="go-create"
            title="将输入框、当前口播或上次稿件送回映作编辑"
            onClick={() => {
              const text = draft[0].trim() || (s.line?.live ? s.line.text : lastText);
              if (s.line?.live && !confirm("返回创作将停止本次口播，继续吗？")) return;
              try {
                if (text) transferDraft(text, "create");
                else location.assign("/create");
              } catch {
                notify("未能送回，请检查稿件长度和浏览器存储");
              }
            }}
          >
            内容创作 ↗
          </button>
        )}
      </div>
      {tab === 2 ? (
        <div className="poses">
          <label className="motion-option">
            <input
              type="checkbox"
              checked={!s.restrained}
              disabled={!!s.end}
              onChange={(e) => update({ ...s, restrained: !e.currentTarget.checked })}
            />
            自动手势 <small>口播中可切换 · 券面 ¥100</small>
          </label>
          {actions.map(([p], i) => (
            <button
              className="pose"
              key={p}
              aria-pressed={s.motion?.pose === p && s.motion.until > Date.now()}
              disabled={!!s.end || !!(s.line?.clipUrl && s.line.until > Date.now())}
              onClick={() => send(p)}
            >
              <span className={"portrait " + ["hello", "love", "", "palms"][i]} />
              {p}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="editor">
            {target && (
              <button
                className="target"
                onClick={() => {
                  cancelTarget();
                  pick("");
                }}
              >
                回复 @{target.user} ×
              </button>
            )}
            <textarea
              aria-label={tab ? "导演指令" : "口播内容"}
              ref={editor}
              disabled={!!s.end}
              maxLength={tab ? 200 : undefined}
              value={draft[tab]}
              placeholder={
                s.end
                  ? "本场试播已结束"
                  : tab
                    ? "输入引导意图，如「讲解核销规则」（关键词匹配演示）"
                    : s.manual
                      ? "输入要回复的内容…"
                      : "粘贴长稿，回车播出 · Shift + 回车换行…"
              }
              onChange={(e) => setDraft(draft.map((t, i) => (i === tab ? e.target.value : t)))}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229 &&
                  !e.shiftKey &&
                  (!tab || e.metaKey || e.ctrlKey)
                ) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <div className="draft-tools">
              {!tab && (
                <label title="关闭自动轮播，只读你发送的文字">
                  <input
                    type="checkbox"
                    checked={!!s.inputOnly}
                    disabled={!!s.end}
                    onChange={(e) => update({ ...s, inputOnly: e.currentTarget.checked })}
                  />
                  只播输入
                </label>
              )}
              {!tab && studioVoice && !s.manual && (
                <label title="从下一次发送开始，播完整篇再循环。接管或停止即结束。">
                  <input
                    type="checkbox"
                    checked={repeat}
                    disabled={!!s.end}
                    onChange={(e) => setRepeat(e.target.checked)}
                  />
                  循环
                </label>
              )}
              {!tab &&
                (studioVoice ? (
                  <button className="ai-copy" type="button" disabled={writing || !!s.end} onClick={writeCopy}>
                    {writing ? "生成中…" : "✦ AI 写口播"}
                  </button>
                ) : (
                  <small>系统语音 · 估算口型</small>
                ))}
              {!tab && studioVoice && !draft[0] && lastText && (
                <button type="button" className="recover" onClick={() => pick(lastText)}>
                  取回稿件
                </button>
              )}
              <span className={draft[tab].length > MAX_SCRIPT ? "over-limit" : ""}>
                {draft[tab].length} / {tab ? 200 : "20,000"}
              </span>
            </div>
          </div>
          <div className="split quick-actions">
            <div className="dropdown">
              <button
                className="text-btn"
                disabled={!!s.end}
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                <WandSparkles size={16} />
                {tab ? "快捷指令" : "快捷话术"}
                <ChevronDown size={14} />
              </button>
              {menu && (
                <>
                  <div className="dismiss" onClick={() => setMenu(false)} />
                  <div className="menu above">
                    {presets.map(([name, line]) => (
                      <button key={name} onClick={() => pick(line)}>
                        <Sparkles size={14} />
                        {name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            {tab === 0 && (
              <>
                <input
                  hidden
                  type="file"
                  ref={files}
                  accept="video/mp4,.mp4"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) insertFile(file);
                    e.target.value = "";
                  }}
                />
                <button
                  className="text-btn purple insert-recording"
                  title="插播本机生成的口型 MP4"
                  disabled={!!s.end || !!s.fault}
                  onClick={() => files.current?.click()}
                >
                  <FileVideo size={16} />
                  插播成片
                </button>
              </>
            )}
            <button
              className="btn primary send"
              disabled={!!s.end}
              onClick={() =>
                draft[tab].trim() ? send() : (editor.current?.focus(), notify("先输入内容或选择快捷话术"))
              }
            >
              <Send size={16} />
              {tab
                ? "发送指令"
                : s.line?.live
                  ? "替换播报"
                  : s.manual
                    ? "发送口播"
                    : repeat && studioVoice
                      ? "循环播报"
                      : s.inputOnly
                        ? "开口说话"
                        : "立即插播"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
