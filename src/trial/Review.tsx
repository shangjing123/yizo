import { useState } from "react";
import {
  Activity,
  BadgeAlert,
  ChartNoAxesColumn,
  ChevronRight,
  CircleHelp,
  Download,
  Hand,
  History,
  MessageSquareText,
  Mic,
  PencilLine,
  RefreshCcw,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { clock, csv, duration, stats, type Entry, type Session } from "./model";
import { Modal } from "./ui";

const formula =
  "每小时介入次数 = 人工介入总次数 ÷ 试播总小时数。每次接管计 1 次，接管内的操作不重复计数。自动托管时单独插播、发送导演指令或指定动作各计 1 次。";
function Summary({ s, now, full = false }: { s: Session; now: number; full?: boolean }) {
  const [info, setInfo] = useState(false);
  const { ms, count, rate, fallback } = stats(s, now);
  return (
    <div className="summary">
      {full && (
        <div>
          <span>试播时长</span>
          <strong>{duration(ms)}</strong>
        </div>
      )}
      <div>
        <span>人工介入</span>
        <strong>
          {count}
          <small>次</small>
        </strong>
      </div>
      <div className="highlight">
        <button onClick={() => setInfo(true)} title={formula}>
          每小时介入 <CircleHelp size={13} />
        </button>
        <strong>
          {rate}
          <small>次</small>
        </strong>
      </div>
      <div>
        <span>自动兜底</span>
        <strong>
          {fallback}
          <small>次</small>
        </strong>
      </div>
      {full && (
        <div>
          <span>失败样例</span>
          <strong>
            {s.events.filter((e) => e.failure).length}
            <small>条</small>
          </strong>
        </div>
      )}
      {info && (
        <Modal title="统计口径" close={() => setInfo(false)}>
          <p>{formula}</p>
          <div className="callout">
            本场已试播 {duration(ms)}，累计介入 {count} 次，每小时介入 {rate} 次。
          </div>
        </Modal>
      )}
    </div>
  );
}
export function exportCsv(s: Session, failures = false) {
  const url = URL.createObjectURL(new Blob([csv(s, Date.now(), failures)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download =
    "映场-模拟试播-" +
    (failures ? "失败样例" : "完整复盘") +
    "-" +
    clock(s.start, true).replace(/[: ]/g, "-") +
    ".csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function eventIcon(e: Entry) {
  if (e.kind === "风险提醒" || e.kind === "异常触发")
    return (
      <span className="log-icon amber">
        <BadgeAlert />
      </span>
    );
  if (e.kind === "自动兜底")
    return (
      <span className="log-icon blue">
        <ShieldCheck />
      </span>
    );
  if (e.kind === "常规问答")
    return (
      <span className="log-icon mint">
        <MessageSquareText />
      </span>
    );
  if (e.kind === "恢复托管" || e.kind === "画面恢复")
    return (
      <span className="log-icon mint">
        <RefreshCcw />
      </span>
    );
  if (e.kind === "人工接管")
    return (
      <span className="log-icon">
        <UserRound />
      </span>
    );
  return (
    <span className="log-icon">
      {e.kind === "口播插播" ? <Mic /> : e.kind === "主播动作" ? <Hand /> : <Activity />}
    </span>
  );
}
function logLabel(e: Entry) {
  if (e.kind === "风险提醒") return "识别到" + e.reason;
  if (e.kind === "常规问答") return "AI 已回复" + e.reason;
  if (e.kind === "自动兜底") return e.reason + "，自动兜底";
  if (e.kind === "人工接管") return "人工接管 · " + e.reason;
  return e.kind;
}
export function Monitor({
  s,
  now,
  open,
  inspect,
}: {
  s: Session;
  now: number;
  open: () => void;
  inspect: (e: Entry) => void;
}) {
  // Keep the latest item per event type in the compact feed.
  const seen = new Set();
  const latest = [...s.events].reverse().filter((e) => {
    if (seen.has(e.kind)) return false;
    seen.add(e.kind);
    return true;
  });
  return (
    <section className="panel monitor">
      <div className="panel-head">
        <h2>
          <ChartNoAxesColumn strokeWidth={2.6} />
          试播数据
        </h2>
        <button className="text-btn" onClick={open}>
          查看复盘
          <ChevronRight size={15} />
        </button>
      </div>
      <Summary s={s} now={now} />
      <div className="log-head">
        <h3 title="每类事件显示最近一条，点击全部查看完整时间线">事件日志</h3>
        <button className="text-btn" onClick={open}>
          全部
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="logs scroll">
        {latest.map((e, i) => (
          <button className="log-line" key={i} onClick={() => inspect(e)}>
            {eventIcon(e)}
            <span>{logLabel(e)}</span>
            <time>{clock(e.at)}</time>
          </button>
        ))}
      </div>
      <button className="btn export" onClick={() => exportCsv(s)}>
        <Download size={16} />
        导出试播记录
      </button>
    </section>
  );
}
export function Annotation({
  event,
  save,
  close,
}: {
  event: Entry;
  save: (event: Entry) => void;
  close: () => void;
}) {
  const [e, set] = useState(event);
  return (
    <Modal title="事件标注" close={close}>
      <div className="callout">
        <strong>
          {e.kind} · {clock(e.at)}
        </strong>
        {e.source && <p>{e.source}</p>}
        <p>{e.detail}</p>
      </div>
      <div className="fields">
        <label>
          适用环节
          <input maxLength={40} value={e.phase} onChange={(ev) => set({ ...e, phase: ev.target.value })} />
        </label>
        <label>
          原因标签
          <input maxLength={40} value={e.reason} onChange={(ev) => set({ ...e, reason: ev.target.value })} />
        </label>
      </div>
      <label>
        复盘备注
        <textarea
          placeholder="记录处理结果、原因或改进建议…"
          maxLength={300}
          value={e.note ?? ""}
          onChange={(ev) => set({ ...e, note: ev.target.value })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={!!e.failure}
          onChange={(ev) => set({ ...e, failure: ev.target.checked })}
        />
        列为失败样例
      </label>
      <div className="end-row">
        <button className="btn" onClick={close}>
          取消
        </button>
        <button className="btn primary" disabled={!e.reason.trim() || !e.phase.trim()} onClick={() => save(e)}>
          保存标注
        </button>
      </div>
    </Modal>
  );
}
export function Review({
  s,
  now,
  sessions,
  select,
  inspect,
}: {
  s: Session;
  now: number;
  sessions: Session[];
  select: (id: number) => void;
  inspect: (e: Entry) => void;
}) {
  const [filter, setFilter] = useState(0);
  const rows = [...s.events]
    .reverse()
    .filter(
      (e) =>
        [true, e.manual, ["异常触发", "风险提醒", "自动兜底", "画面恢复"].includes(e.kind), e.failure][filter],
    );
  return (
    <div className="review">
      <div className="review-tools">
        <div className="row">
          <History size={19} />
          <select aria-label="复盘场次" value={s.start} onChange={(e) => select(Number(e.target.value))}>
            {sessions.map((item) => (
              <option key={item.start} value={item.start}>
                {clock(item.start, true)} {item.seeded ? "· 含预置样例" : "· 自主演练"}{" "}
                {item.end ? "" : "· 进行中"}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <button
            className="btn"
            disabled={!s.events.some((e) => e.failure)}
            onClick={() => exportCsv(s, true)}
          >
            <Download size={16} />
            导出失败样例
          </button>
          <button className="btn primary" onClick={() => exportCsv(s)}>
            <Download size={16} />
            导出完整复盘
          </button>
        </div>
      </div>
      <section className="panel review-stats">
        <Summary full s={s} now={now} />
        <p>{formula}</p>
      </section>
      <section className="panel records">
        <div className="filters">
          {["全部事件", "人工介入", "异常与兜底", "失败样例"].map((label, i) => (
            <button key={label} className={filter === i ? "selected" : ""} onClick={() => setFilter(i)}>
              {label}
            </button>
          ))}
        </div>
        <div className="scroll records-table">
          <table>
            <thead>
              <tr>
                {["发生时间", "事件类型", "适用环节", "原因标签", "触发内容与处理记录", "复盘备注", "操作"].map(
                  (c) => (
                    <th key={c}>{c}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((e, i) => (
                <tr key={i}>
                  <td>
                    <time>{clock(e.at)}</time>
                    {e.seed && <small>预置样例</small>}
                  </td>
                  <td>
                    <div className="kind">
                      {eventIcon(e)}
                      {e.kind}
                    </div>
                  </td>
                  <td>{e.phase}</td>
                  <td>
                    {e.reason}
                    {e.failure && <small className="red">失败样例</small>}
                  </td>
                  <td>
                    {e.source && <p>{e.source}</p>}
                    {e.detail}
                  </td>
                  <td>{e.note || "—"}</td>
                  <td>
                    <button className="text-btn purple" onClick={() => inspect(e)}>
                      <PencilLine size={15} />
                      标注
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <div className="empty">这场试播还没有此类记录</div>}
        </div>
      </section>
    </div>
  );
}
