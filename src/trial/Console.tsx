import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Bot,
  ChartColumn,
  ChevronDown,
  CircleHelp,
  FlaskConical,
  Hand,
  LayoutDashboard,
  MonitorPlay,
  Play,
  RotateCcw,
  Settings,
  Square,
  Zap,
} from "lucide-react";
import {
  ROOM,
  createSession,
  current,
  duration,
  finish,
  reasons,
  recover,
  resume,
  scenarios,
  scripts,
  simulate,
  stats,
  take,
  type Entry,
  type Message,
  type Scenario,
  type Session,
} from "./model";
import { Avatar, Brand, Channel, Modal, Wave } from "./ui";
import Preview from "./Preview";
import { presenterReady } from "./presenter";
import type { Progress } from "./rundown";
import { studioVoice, pauseVoice } from "./liveVoice";
import { Annotation, Monitor, Review } from "./Review";
import { Controls, Queue } from "./Controls";

const labels: Record<string, string> = {
  团购讲解: "正在讲解团购券",
  核销说明: "正在讲解核销流程",
  互动暖场: "正在暖场互动",
  使用规则: "正在说明使用规则",
  常规问答: "正在回复弹幕",
  口播插播: "正在插播",
  导演指令: "正在执行指令",
  人工口播: "正在人工口播",
  模板回复: "正在播报兜底话术",
};
const STORE = "yingchang-studio-v1";
function load() {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) {
      const saved = JSON.parse(raw) as { sessions: Session[]; at: number };
      const s = saved.sessions[0];
      if (s.line?.clipUrl || s.line?.live) delete s.line;
      if (!s.end) {
        const elapsed = Math.max(0, now - saved.at);
        s.idleMs += elapsed;
        for (const item of [s.motion, s.line, s.fault]) if (item) item.until += elapsed;
      }
      return saved.sessions;
    }
  } catch {
    /* Private browsing can disable storage. */
  }
  return [{ ...createSession(now, true), inputOnly: studioVoice }];
}

function Intervene({
  s,
  m,
  confirm,
  close,
}: {
  s: Session;
  m?: Message;
  confirm: (reason: string, note: string) => void;
  close: () => void;
}) {
  const [reason, setReason] = useState(
    m?.tag && reasons.includes(m.tag) ? m.tag : s.fault ? "播出异常" : "主动调整",
  );
  const [note, setNote] = useState("");
  return (
    <Modal title="人工接管" close={close}>
      <p>接管后暂停自动讲解和回复，预览画面保持开启。</p>
      {m && (
        <div className="callout">
          <strong>@{m.user}</strong>
          <p>{m.text}</p>
        </div>
      )}
      <div>
        <h3>介入原因</h3>
        <div className="choices">
          {reasons.map((r) => (
            <button key={r} className={"btn" + (reason === r ? " chosen" : "")} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
      </div>
      <label>
        补充说明{reason === "其他" ? "" : "（选填）"}
        <textarea
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="例如，到店无法核销，需要联系门店确认"
        />
      </label>
      <div className="end-row">
        <button className="btn" onClick={close}>
          取消
        </button>
        <button
          className="btn primary"
          disabled={reason === "其他" && !note.trim()}
          onClick={() => confirm(reason, note.trim())}
        >
          <Hand size={16} />
          确认接管
        </button>
      </div>
    </Modal>
  );
}

type Dialog = "help" | "settings" | "take" | "end" | "new" | "annotate";
export default function Console() {
  const [sessions, setSessions] = useState(() => {
    const list = load();
    try {
      if (studioVoice && list[0].end && sessionStorage.getItem("yizo-transfer-live"))
        return [{ ...createSession(Date.now()), inputOnly: true }, ...list];
    } catch {}
    return list;
  });
  const [presenterIndex, setPresenterIndex] = useState(0);
  const s = presenterReady ? { ...sessions[0], presenterIndex } : sessions[0];
  const [now, tick] = useState(Date.now);
  const [speaking, setSpeaking] = useState<Progress & { id: number }>();
  const [paused, setPaused] = useState<number>();
  const isPaused = !!paused && paused === s.line?.until;
  const activeLine = !!speaking && speaking.id === s.line?.until ? speaking : undefined;
  const [page, setPage] = useState(0);
  const [selected, select] = useState(s.start);
  const review = sessions.find((item) => item.start === selected) ?? s;
  const [modal, setModal] = useState<Dialog>();
  const [menu, setMenu] = useState(false);
  const [msg, setMsg] = useState<Message>();
  const [target, setTarget] = useState<number>();
  const [focusId, focus] = useState(0);
  const [event, setEvent] = useState<Entry>();
  const [toast, setToast] = useState("");
  const [saved, save] = useState(true);
  const [operator, setOperator] = useState(() => {
    try {
      return localStorage.getItem("yingchang-name") || "小映";
    } catch {
      return "小映";
    }
  });
  const [newName, setNewName] = useState(operator);
  const tm = useRef<number>(0);
  const notify = (text: string) => {
    clearTimeout(tm.current);
    setToast(text);
    tm.current = window.setTimeout(() => setToast(""), 2600);
  };
  const close = () => setModal(undefined);
  // A late completion from an interrupted sentence must never clear a newer one.
  function release(id: number) {
    setSessions((list) => {
      const [session, ...history] = list;
      return session.line?.until === id ? [{ ...session, line: undefined }, ...history] : list;
    });
  }
  const update = (session: Session) => {
    tick(Date.now());
    setSessions((list) => [session, ...list.slice(1)]);
  };
  const go = (p: number) => {
    setPage(p);
    select(s.start);
    setMenu(false);
    window.scrollTo(0, 0);
  };
  const inspect = (e: Entry) => {
    setEvent(e);
    setModal("annotate");
  };
  const intervene = (m?: Message) => {
    if (s.manual && m) {
      setTarget(m.id);
      return;
    }
    if (s.manual) {
      update(resume(s, Date.now()));
      setTarget(undefined);
      notify("已恢复 AI 托管");
      return;
    }
    setMsg(m);
    setModal("take");
  };
  const trigger = (name: Scenario) => {
    const next = simulate(s, Date.now(), name);
    setMenu(false);
    if (next === s) {
      notify(
        s.fault
          ? "正在重连，请稍后再试"
          : s.inputOnly
            ? "请先关闭只播输入"
            : s.line?.live
              ? "请先停止口播"
              : "请先恢复 AI 托管",
      );
      return;
    }
    update(next);
    if (next.queue !== s.queue) focus(next.queue[0].id);
    notify(
      next.queue !== s.queue
        ? next.queue[0].reply
          ? "常规弹幕已由 AI 回复"
          : "已加入待介入队列"
        : next.fault !== s.fault
          ? "已切换至备用画面，6.5 秒后重连"
          : "已记录异常并切换至兜底话术",
    );
  };
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 500);
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("keydown", esc);
    return () => {
      clearInterval(id);
      document.removeEventListener("keydown", esc);
      clearTimeout(tm.current);
    };
  }, []);
  useEffect(() => {
    if (!s.fault) return;
    const id = setTimeout(
      () => {
        update(recover(s, Math.max(Date.now(), s.fault!.until)));
        notify("画面已自动恢复");
      },
      Math.max(0, s.fault.until - Date.now()),
    );
    return () => clearTimeout(id);
  }, [sessions, presenterIndex]);
  useEffect(() => {
    const store = () => {
      try {
        localStorage.setItem(STORE, JSON.stringify({ at: Date.now(), sessions }));
        save(true);
      } catch {
        save(false);
      }
    };
    store();
    window.addEventListener("pagehide", store);
    const id = setInterval(store, 10000);
    return () => {
      window.removeEventListener("pagehide", store);
      clearInterval(id);
    };
  }, [sessions]);
  const viewed = page ? review : s;
  const { ms } = stats(viewed, now);
  const { phase, text } = current(s, now);
  const live = !!s.line?.live;
  const idle = phase === "等待输入" || phase === "等待人工口播";

  return (
    <>
      <header className="top">
        <div className="wrap top-inner">
          <Brand />
          {studioVoice && (
            <a href="/" className="yizo-home">
              首页
            </a>
          )}
          <div className="separator" />
          <nav>
            {["直播导播台", "试播复盘"].map((label, i) => (
              <button key={i} className={page === i ? "selected" : ""} onClick={() => go(i)}>
                {i ? <ChartColumn /> : <LayoutDashboard />}
                {label}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button className="demo" onClick={() => setModal("help")}>
              <FlaskConical size={14} />
              模拟试播
            </button>
            <button className="icon" title="使用帮助" aria-label="使用帮助" onClick={() => setModal("help")}>
              <CircleHelp />
            </button>
            <button
              className="icon"
              title="设置"
              aria-label="设置"
              onClick={() => {
                setNewName(operator);
                setModal("settings");
              }}
            >
              <Settings />
            </button>
            <span className="separator" />
            <button
              className="profile"
              aria-label="导播设置"
              title={"导播 " + operator}
              onClick={() => {
                setNewName(operator);
                setModal("settings");
              }}
            >
              <Avatar index={6} />
              <span>{operator}</span>
              <ChevronDown size={14} />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="room split">
          <div className="room-title">
            <Channel />
            <h1>{ROOM}</h1>
            <i className="separator" />
            <span className={"live-status" + (viewed.end ? " offline" : "")}>
              <i />
              {viewed.end ? "已结束" : "试播中"}
            </span>
            <time>{duration(ms)}</time>
          </div>
          <div className="room-actions">
            {page === 1 ? (
              <button className="btn" onClick={() => go(0)}>
                <MonitorPlay size={16} />
                返回导播台
              </button>
            ) : (
              !s.end && (
                <>
                  <div className="dropdown">
                    <button className="btn simulate" onClick={() => setMenu(!menu)} aria-expanded={menu}>
                      <Zap size={16} />
                      模拟事件
                      <ChevronDown size={14} />
                    </button>
                    {menu && (
                      <>
                        <div className="dismiss" onClick={() => setMenu(false)} />
                        <div className="menu scenarios">
                          <p>观众弹幕</p>
                          {scenarios.slice(0, 5).map((name) => (
                            <button key={name} onClick={() => trigger(name)}>
                              {name}
                            </button>
                          ))}
                          <p>异常演练</p>
                          {scenarios.slice(5).map((name) => (
                            <button
                              key={name}
                              disabled={["冷场暖场", "模型超时"].includes(name) ? !!s.manual : !!s.fault}
                              onClick={() => trigger(name)}
                            >
                              {name}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                  <button className="btn danger" onClick={() => setModal("end")}>
                    <Square size={12} strokeWidth={2.8} fill="currentColor" />
                    结束试播
                  </button>
                </>
              )
            )}
            {s.end && (
              <button className="btn primary" onClick={() => setModal("new")}>
                <Play size={15} />
                开始新试播
              </button>
            )}
          </div>
        </div>
        {!saved && <p className="warning">浏览器无法保存试播，请在关闭前导出记录。</p>}
        <div hidden={page !== 0}>
          <div className="dashboard">
            <Preview
              s={s}
              now={now}
              notify={notify}
              visible={page === 0}
              next={() => setPresenterIndex((i) => (i + 1) % scripts.length)}
              release={release}
              speaking={setSpeaking}
            />
            <Queue key={s.start} s={s} intervene={intervene} focusId={focusId} />
            <section className="panel host">
              <div className="panel-head">
                <h2>
                  <Bot />
                  数字人状态
                </h2>
                <span className={"pill" + (s.manual ? " manual" : s.end ? " offline" : "")}>
                  <i />
                  {s.end ? "已下播" : s.manual ? "人工接管中" : s.inputOnly ? "输入模式" : "AI 托管中"}
                </span>
              </div>
              <div className={"voice" + (s.manual ? " manual" : "")}>
                <div className="split">
                  <strong>
                    <AudioLines size={18} />
                    {live
                      ? activeLine
                        ? (isPaused ? "已暂停 " : "") +
                          (s.line?.repeat ? "第" + activeLine.round + "轮 · " : "") +
                          activeLine.index +
                          " / " +
                          activeLine.count +
                          " 句"
                        : "正在合成语音…"
                      : (labels[phase] ?? phase)}
                  </strong>
                  {live ? (
                    <div className="voice-actions">
                      {studioVoice && activeLine && (
                        <button
                          className="hold"
                          onClick={async () => {
                            const id = s.line!.until;
                            try {
                              await pauseVoice(!isPaused);
                              setPaused(isPaused ? undefined : id);
                            } catch {
                              notify("暂停失败，请检查浏览器音频权限");
                            }
                          }}
                        >
                          {isPaused ? "继续" : "暂停"}
                        </button>
                      )}
                      <button className="live-stop" onClick={() => release(s.line!.until)}>
                        <Square size={11} fill="currentColor" />
                        停止口播
                      </button>
                    </div>
                  ) : (
                    !s.end && !idle && <Wave />
                  )}
                </div>
                <p className="scroll">{live ? activeLine?.text || "正在准备第一句…" : text}</p>
              </div>
              <button className="btn primary take" disabled={!!s.end} onClick={() => intervene()}>
                {s.manual ? <RotateCcw /> : <Hand />}
                {s.manual ? "恢复 AI 托管" : "人工接管"}
              </button>
            </section>
            <Controls
              key={"ctrl" + s.start}
              s={s}
              target={s.queue.find((m) => m.id === target && m.status === "待介入")}
              cancelTarget={() => setTarget(undefined)}
              update={update}
              notify={notify}
            />
            <Monitor s={s} now={now} open={() => go(1)} inspect={inspect} />
          </div>
        </div>
        {page === 1 && <Review s={review} now={now} sessions={sessions} select={select} inspect={inspect} />}
      </main>
      {modal === "take" && (
        <Intervene
          s={s}
          m={msg}
          close={close}
          confirm={(reason, note) => {
            setTarget(msg?.id);
            update(take(s, Date.now(), reason, note, msg));
            close();
            notify(msg ? "已接管，请核对回复后发送" : "已接管，自动讲解与回复已暂停");
          }}
        />
      )}
      {modal === "annotate" && event && (
        <Annotation
          event={event}
          close={close}
          save={(entry) => {
            setSessions((list) =>
              list.map((item) =>
                item.start === viewed.start
                  ? { ...item, events: item.events.map((e) => (e === event ? entry : e)) }
                  : item,
              ),
            );
            close();
            notify("标注已保存");
          }}
        />
      )}
      {modal === "end" && (
        <Modal title="结束本场试播？" close={close}>
          <p>
            本场已试播 {duration(ms)}，人工介入 {stats(s, now).count}{" "}
            次。结束后将停止计时，保留本场日志并打开复盘。
          </p>
          <div className="end-row">
            <button className="btn" onClick={close}>
              继续试播
            </button>
            <button
              className="btn danger"
              onClick={() => {
                update(finish(s, Date.now()));
                go(1);
                close();
              }}
            >
              结束并复盘
            </button>
          </div>
        </Modal>
      )}
      {modal === "new" && (
        <Modal title="开始新试播" close={close}>
          <p>历史场次保留在「试播复盘」中。从零开始时可通过「模拟事件」添加弹幕和异常。</p>
          <div className="end-row">
            {["加载演示样例", "从零开始"].map((label, i) => (
              <button
                key={label}
                className={"btn" + (i ? " primary" : "")}
                onClick={() => {
                  const next = { ...createSession(Date.now(), !i), inputOnly: s.inputOnly };
                  setPresenterIndex(0);
                  setSessions([next, ...sessions]);
                  tick(Date.now());
                  setPage(0);
                  select(next.start);
                  setTarget(undefined);
                  focus(0);
                  close();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {modal === "help" && (
        <Modal title="映作试播指南" close={close}>
          <div className="callout">
            这是本地交互演示。主播形象由 AI 合成，观众、网络状态与异常均为模拟，未连接抖音或真实推流服务。
          </div>
          <div>
            <b>实时口播</b>
            　可输入两万字，选「循环」后整稿反复播报。在数字人状态区暂停或结束。输入文字后按回车发送，Shift +
            回车换行。再发一句会打断当前句。开启「只播输入」后，小映会安静等待下一句。
            {studioVoice
              ? "本机语音模型按发音时间驱动口型。小映会跟随台词和语气做动作，可在「主播动作」里随时切换或关闭自动手势。"
              : "直接打开网页使用系统中文语音和估算口型。用「启动实时口播」获得精确的发音时间。"}
          </div>
          <p>
            <b>处理弹幕</b>　点击「介入」并选择原因，确认接管后核对口播稿并发送，再恢复 AI 托管。
          </p>
          <p>
            <b>演练异常</b>　通过「模拟事件」触发冷场、模型超时或卡帧，观察兜底、重连和事件记录。
          </p>
          <p>
            <b>查看复盘</b>
            　点击日志可修改标签、补充备注和标记失败样例。首场包含预置记录，结束后可新建空白试播。
          </p>
          <p>记录在本机浏览器保存。关闭导播页后停止计时，建议用同一个窗口操作。</p>
        </Modal>
      )}
      {modal === "settings" && (
        <Modal title="导播设置" close={close}>
          <label>
            导播昵称
            <input value={newName} maxLength={8} onChange={(e) => setNewName(e.target.value)} />
          </label>
          <p>
            本机已保存 {sessions.length} 场模拟试播。
            {!s.end ? "结束本场后，可创建不含预置样例的空白场次。" : ""}
          </p>
          <div className="end-row">
            <button className="btn" onClick={close}>
              取消
            </button>
            <button
              className="btn primary"
              disabled={!newName.trim()}
              onClick={() => {
                setOperator(newName.trim());
                try {
                  localStorage.setItem("yingchang-name", newName.trim());
                } catch {
                  save(false);
                }
                close();
              }}
            >
              保存设置
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  );
}
