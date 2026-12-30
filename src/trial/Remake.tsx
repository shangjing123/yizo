import { useRef, useState, useEffect } from "react";
import { Brand } from "./ui";
import { record } from "./record";
import { FileVideo, Download, ArrowLeft } from "lucide-react";
import "./remake.css";

export default function Remake() {
  const [voice, setVoice] = useState(true);
  const [file, choose] = useState<File>();
  const [retail, offer] = useState(false);
  const [form, setForm] = useState({
    title: "星悦广场 · 晚餐时间",
    product: "招牌鸡肉煲单人餐",
    price: "25.80",
    note: "含米饭和饮料 · 到店前请确认门店",
  });
  const [script, edit] = useState("");
  const [message, status] = useState("仅在本机处理，请使用已获授权的素材。");
  const [result, save] = useState<{ src: string; name: string }>();
  const [busy, setBusy] = useState(false);
  const cancel = useRef<AbortController | null>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.src);
    },
    [result],
  );
  useEffect(() => () => cancel.current?.abort(), []);
  const submit = async () => {
    if (busy) return;
    if (voice && !file) return status("先选择有清晰人声的视频或音频。");
    if (!voice && (!script.trim() || script.length > 350)) return status("请输入 1 至 350 字短片台词。");
    if (retail && (!form.title.trim() || !form.product.trim() || !/^\d{1,5}(\.\d{1,2})?$/.test(form.price)))
      return status("请核对标题、商品名称和价格。");
    if (result && !confirm("这将替换当前预览，请先保存想保留的成片。继续吗？")) return;
    setBusy(true);
    save(undefined);
    const controller = (cancel.current = new AbortController());
    try {
      const blob = await record(
        canvas.current!,
        voice ? file! : script.trim(),
        { ...form, price: Number(form.price).toFixed(2), product: retail ? form.product : "" },
        controller.signal,
        status,
      );
      save({
        src: URL.createObjectURL(blob),
        name:
          "映作-小映-" + (voice ? "原声重演" : "口播短片") + (blob.type.includes("mp4") ? ".mp4" : ".webm"),
      });
      status("制作完成。请试听并检查画面，离开前记得保存视频。");
    } catch (e) {
      status(
        controller.signal.aborted
          ? "已取消制作，原素材不变。"
          : e instanceof Error
            ? e.message
            : "制作失败，请重试。",
      );
    } finally {
      setBusy(false);
      cancel.current = null;
    }
  };
  return (
    <div className="remake">
      <header>
        <div>
          <a href="/">
            <Brand />
          </a>
          <a href="/create">
            <ArrowLeft size={16} />
            内容创作
          </a>
          <a href="/live">直播导播台</a>
        </div>
      </header>
      <main>
        <section>
          <h1>原声重演</h1>
          <p>让小映重新出镜，生成一条 9∶16 竖屏短片。仅提取原声，画面和动作由数字人重新演绎。</p>
          <fieldset disabled={busy}>
            <div className="tabs">
              <button className={voice ? "selected" : ""} onClick={() => setVoice(true)}>
                保留原声
              </button>
              <button className={!voice ? "selected" : ""} onClick={() => setVoice(false)}>
                台词合成
              </button>
            </div>
            {voice ? (
              <>
                <label className="source-file">
                  <FileVideo size={27} />
                  <b>{file?.name || "选择视频或音频"}</b>
                  <span>MP4、MOV、WAV、MP3 · 最长 90 秒 · 最大 120 MB</span>
                  <input
                    aria-label="选择视频或音频"
                    type="file"
                    accept="video/mp4,video/quicktime,audio/*"
                    onChange={(e) => {
                      choose(e.target.files?.[0]);
                      status("原片不会被上传或覆盖。");
                    }}
                  />
                </label>
                <p>按声音强弱和频率估算口型。多人说话和背景音乐会影响同步，建议使用干净的单人声。</p>
              </>
            ) : (
              <>
                <textarea
                  aria-label="短片台词"
                  value={script}
                  onChange={(e) => edit(e.target.value)}
                  placeholder="输入短片台词，自动合成中文语音、口型与字幕。"
                />
                <div className="split">
                  <button
                    onClick={() => {
                      try {
                        edit(sessionStorage.getItem("yizo-session-script") || "");
                      } catch {
                        status("未读取到本页草稿。");
                      }
                    }}
                  >
                    读取创作草稿
                  </button>
                  <span>{script.length} / 350</span>
                </div>
              </>
            )}
            <label className="with-offer">
              <input type="checkbox" checked={retail} onChange={(e) => offer(e.target.checked)} />
              展示商品卡
            </label>
            {retail && (
              <div className="record-info">
                {(
                  [
                    ["title", "直播标题", 15],
                    ["product", "商品名称", 16],
                    ["price", "到手价", 8],
                    ["note", "底部说明", 22],
                  ] as const
                ).map(([key, name, limit]) => (
                  <label key={key}>
                    {name}
                    <input
                      value={form[key]}
                      maxLength={limit}
                      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <div className="film-actions">
            {busy ? (
              <button className="btn" onClick={() => cancel.current?.abort()}>
                取消制作
              </button>
            ) : (
              <button className="btn primary" onClick={submit}>
                {result ? "重新制作" : "制作短片"}
              </button>
            )}
            {result && (
              <a className="btn" href={result.src} download={result.name}>
                <Download size={17} />
                保存视频
              </a>
            )}
          </div>
          <p role="status">{message}</p>
        </section>
        <aside>
          <div className="vertical">
            <canvas ref={canvas} width={720} height={1280} hidden={!busy} />
            {!busy && !result && (
              <>
                <img src="/host.png" alt="数字人小映" />
                <span>小映 · AI 合成内容</span>
              </>
            )}
            {result && <video controls playsInline src={result.src} />}
          </div>
          <div className="legend">720 × 1280　·　{result ? "最近生成" : busy ? "渲染预览" : "出镜形象"}</div>
        </aside>
      </main>
    </div>
  );
}
