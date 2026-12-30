import { useState, useEffect, useRef } from "react";
import { Modal } from "./ui";
import { duckVoice } from "./liveVoice";

export type Shop = { title: string; item: string; price: string; note: string; photo: string };
const demo: Shop = {
  title: "星悦广场 · 晚餐时间",
  item: "招牌鸡肉煲单人餐",
  price: "25.80",
  note: "含米饭和饮料 · 到店前请确认门店",
  photo: "",
};
export function Sign({ shop }: { shop: Shop }) {
  return (
    <div className="shop-sign">
      <div className="offer-heading">{shop.title}</div>
      <div className="offer-paper">
        {shop.photo ? (
          <img src={shop.photo} alt="商品" />
        ) : (
          <div className="ticket">
            今日
            <br />
            推荐
          </div>
        )}
        <div>
          <b>{shop.item}</b>
          <strong>¥ {shop.price}</strong>
        </div>
      </div>
      <span>{shop.note}</span>
    </div>
  );
}

export function ShopPanel({
  shop,
  apply,
  active,
  notify,
}: {
  shop?: Shop;
  apply: (s?: Shop) => void;
  active: boolean;
  notify: (s: string) => void;
}) {
  const [show, open] = useState(false);
  const [draft, set] = useState<Shop>(demo);
  const [bed, music] = useState<File>();
  const [side, voice] = useState<File>();
  const [level, adjust] = useState(12);
  const [playing, play] = useState(false);
  const [talking, talk] = useState(false);
  const bg = useRef<HTMLAudioElement>(null),
    extra = useRef<HTMLAudioElement>(null);
  const [problem, report] = useState("");
  useEffect(() => {
    const el = bg.current!;
    if (!bed) {
      el.src = "/bed.m4a";
      return () => {
        el.pause();
        play(false);
      };
    }
    const url = URL.createObjectURL(bed);
    el.src = url;
    return () => {
      el.pause();
      play(false);
      URL.revokeObjectURL(url);
    };
  }, [bed]);
  useEffect(() => {
    const el = extra.current!;
    if (!side) return;
    const url = URL.createObjectURL(side);
    el.src = url;
    return () => {
      el.pause();
      talk(false);
      duckVoice(false);
      URL.revokeObjectURL(url);
    };
  }, [side]);
  useEffect(() => {
    bg.current!.volume = (level / 100) * (talking ? 0.35 : 1);
    duckVoice(talking);
    return () => duckVoice(false);
  }, [level, talking]);
  useEffect(() => {
    if (!active || !shop) {
      bg.current?.pause();
      extra.current?.pause();
      talk(false);
      play(false);
    }
  }, [active, !!shop]);
  const assist = async () => {
    const el = extra.current!;
    if (talking) {
      el.pause();
      talk(false);
      return;
    }
    el.currentTime = 0;
    try {
      await el.play();
    } catch {
      notify("助播录音无法播放，请选择 MP3 或 WAV 文件");
    }
  };
  const toggle = async () => {
    if (playing) return bg.current?.pause();
    try {
      await bg.current!.play();
    } catch {
      notify("背景音无法播放，请更换音频文件");
    }
  };
  return (
    <>
      <audio ref={bg} loop onPlay={() => play(true)} onPause={() => play(false)} />
      <audio ref={extra} onPlay={() => talk(true)} onPause={() => talk(false)} onEnded={() => talk(false)} />
      <button
        className="shop-toggle"
        onClick={() => {
          report("");
          open(true);
        }}
      >
        {shop ? "场景设置" : "商品场景"}
      </button>
      {shop && (
        <button className="shop-toggle" disabled={!active} onClick={toggle}>
          {playing ? "停背景音" : "放背景音"}
        </button>
      )}
      {shop && side && (
        <button className="shop-toggle" disabled={!active} onClick={assist}>
          {talking ? "停助播" : "插助播"}
        </button>
      )}
      {show && (
        <Modal title="商品场景与混音" close={() => open(false)}>
          <div className="shop-form">
            <p>默认是一份演示套餐。修改商品后，请核对口播里的价格和规则。场景会同步到独立窗口。</p>
            <label>
              直播标题
              <input
                maxLength={15}
                value={draft.title}
                onChange={(e) => set({ ...draft, title: e.target.value })}
              />
            </label>
            <label>
              商品名称
              <input
                maxLength={16}
                value={draft.item}
                onChange={(e) => set({ ...draft, item: e.target.value })}
              />
            </label>
            <label>
              到手价（元）
              <input
                inputMode="decimal"
                maxLength={8}
                value={draft.price}
                onChange={(e) => set({ ...draft, price: e.target.value })}
              />
            </label>
            <label>
              底部说明
              <input
                maxLength={22}
                value={draft.note}
                onChange={(e) => set({ ...draft, note: e.target.value })}
              />
            </label>
            <label>
              商品图片
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const img = await createImageBitmap(f);
                    const canvas = document.createElement("canvas");
                    canvas.width = canvas.height = 360;
                    const size = Math.min(img.width, img.height);
                    canvas
                      .getContext("2d")!
                      .drawImage(
                        img,
                        (img.width - size) / 2,
                        (img.height - size) / 2,
                        size,
                        size,
                        0,
                        0,
                        360,
                        360,
                      );
                    img.close();
                    set((s) => ({ ...s, photo: canvas.toDataURL("image/jpeg", 0.91) }));
                    report("");
                  } catch {
                    report("读取图片失败，请换一张图片。");
                  }
                }}
              />
            </label>
            {draft.photo && <button onClick={() => set({ ...draft, photo: "" })}>移除商品图</button>}
            <p>
              默认有映作原创配乐。也可选择自有或已获授权的音频。应用场景后，在预览下方分别播放。助播时自动降低主声音量，口型仍跟随主声。
            </p>
            <label>
              背景音循环
              <input type="file" accept="audio/*" onChange={(e) => music(e.target.files?.[0])} />
            </label>
            <label>
              音量 {level}%
              <input type="range" min="0" max="60" value={level} onChange={(e) => adjust(+e.target.value)} />
            </label>
            <label>
              助播录音
              <input type="file" accept="audio/*" onChange={(e) => voice(e.target.files?.[0])} />
            </label>
            {bed && <button onClick={() => music(undefined)}>恢复默认配乐 · {bed.name.slice(0, 20)}</button>}
            {side && <button onClick={() => voice(undefined)}>移除助播 · {side.name.slice(0, 20)}</button>}
            {problem && <p role="alert">{problem}</p>}
            <div className="split">
              <button
                className="btn"
                onClick={() => {
                  apply(undefined);
                  open(false);
                }}
              >
                切回纯净画面
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  if (!draft.item.trim() || !draft.title.trim() || !/^\d{1,5}(\.\d{1,2})?$/.test(draft.price))
                    return report("请填写标题、商品名和有效价格。");
                  apply({ ...draft, price: Number(draft.price).toFixed(2) });
                  open(false);
                }}
              >
                应用商品场景
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
