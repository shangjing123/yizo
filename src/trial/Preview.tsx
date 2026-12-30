import { Sign, ShopPanel, type Shop } from "./Shop";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Captions,
  Eye,
  Maximize,
  Minimize,
  MonitorPlay,
  PanelsTopLeft,
  Signal,
  Square,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from "lucide-react";
import { current, type Session } from "./model";
import { Wave } from "./ui";
import { compositor, readyFace } from "./liveFace";
import { director } from "./bodyMotion";
import { makeRenderer, readyBody } from "./bodyRenderer";
import { liveSpeech, studioVoice, unlockVoice, type PerformanceSample } from "./liveVoice";
import type { Progress } from "./rundown";
import { rest } from "./articulation";
import VideoLibrary from "./VideoLibrary";
import { presenterBeat, presenterCaption, presenterClip, presenterReady } from "./presenter";

function subtitle(text: string, fraction: number) {
  const lines = text.replace(/\s+/g, " ").match(/.{1,29}(?:[。！？，、]|$)|.{1,30}/gu) || [text];
  const index = Math.floor(fraction * lines.length);
  return lines[Math.max(0, Math.min(lines.length - 1, index))];
}
export default function Preview({
  s,
  now,
  notify,
  visible,
  next,
  release,
  speaking,
}: {
  s: Session;
  now: number;
  notify: (msg: string) => void;
  visible: boolean;
  next: () => void;
  release: (id: number) => void;
  speaking: (position: Progress & { id: number }) => void;
}) {
  const [shop, apply] = useState<Shop>();
  const [sub, setSub] = useState(true);
  const [sound, setSound] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [popup, setPopup] = useState<Window | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const mirror = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [position, setPosition] = useState(0);
  const [fps, setFps] = useState<number>();
  const [caption, setCaption] = useState({ id: 0, line: "" });
  const mainCanvas = useRef<HTMLCanvasElement>(null);
  const extraCanvas = useRef<HTMLCanvasElement>(null);
  const sample = useRef<() => PerformanceSample>(() => rest);
  const latest = useRef({ release, notify });
  latest.current = { release, notify };

  const { phase, text } = current(s, now);
  const pose = s.motion && s.motion.until > now ? s.motion.pose : "";
  const waiting = !!s.end || phase === "等待人工口播" || phase === "等待输入";
  const inserted = s.line && (s.line.live || s.line.until > now) ? s.line.until : 0;
  const localClip = inserted ? s.line?.clipUrl : undefined;
  const live = !!(inserted && s.line?.live);
  const clip = !live && !waiting && !unavailable && !s.fault ? (localClip ?? presenterClip(text)) : undefined;
  useEffect(() => {
    if (localClip) return () => URL.revokeObjectURL(localClip);
  }, [localClip]);
  const active = visible || !!popup;
  const fraction =
    s.line && s.line.until > now
      ? 1 - (s.line.until - now) / Math.max(10000, s.line.text.length * 320)
      : ((now - s.start - s.idleMs) % 12000) / 12000;
  const rig = !s.end && !s.fault && !localClip;
  const scene = {
    commerce: !!shop,
    motion: pose ? s.motion : undefined,
    clip,
    text,
    restrained: !!s.restrained,
  };
  const stage = useRef(scene);
  stage.current = scene;
  const voiceOn = rig && !clip && !waiting && (live || sound);
  const said = voiceOn
    ? caption.id === inserted
      ? caption.line
      : ""
    : clip
      ? presenterCaption(text, position)
      : subtitle(text, fraction);
  useEffect(() => {
    const v = player.current;
    if (!v || !clip) return;
    if (!active) {
      v.pause();
      return;
    }
    setPosition(0);
    v.currentTime = 0;
    void v.play().catch((e) => {
      if (e.name !== "NotAllowedError") return;
      v.muted = true;
      setSound(false);
      void v.play().catch((err) => {
        if (err.name !== "AbortError") setUnavailable(true);
      });
    });
    return () => v.pause();
  }, [clip, inserted, active, s.start]);

  function syncMirror() {
    const v = player.current;
    const m = mirror.current;
    if (v && m && m.readyState >= 1 && Math.abs(m.currentTime - v.currentTime) > 0.09) {
      m.currentTime = v.currentTime;
    }
  }
  function audioToggle() {
    if (!sound) unlockVoice();
    const v = player.current;
    if (v && !sound) {
      v.muted = false;
      v.currentTime = 0;
      if (mirror.current) mirror.current.currentTime = 0;
      void v.play().catch(() => setSound(false));
    } else if (!presenterReady && !window.speechSynthesis) {
      return notify("当前浏览器不支持语音试听");
    }
    setSound(!sound);
  }
  useEffect(() => {
    if (!active || !rig) return;
    let stop = false,
      raf = 0,
      last = -100;
    let clock: Window = window;
    let switchClock = () => {};
    const start = performance.now();
    const drive = director();
    let fpsStart = start,
      frames = 0;
    let renderer: ReturnType<typeof makeRenderer> | undefined;
    function fallback() {
      renderer?.dispose();
      renderer = undefined;
      latest.current.notify("动作渲染不可用，已保留原有口型和声音");
    }
    void Promise.all([
      readyFace(),
      readyBody().then(
        () => true,
        () => false,
      ),
    ]).then(
      ([, loaded]) => {
        if (stop) return;
        const paint = compositor();
        try {
          if (loaded) renderer = makeRenderer();
          else fallback();
        } catch {
          fallback();
        }
        function refresh(now: number) {
          if (stop) return;
          if (now - last > 30) {
            const sec = (performance.now() - start) / 1000;
            const targets = [mainCanvas.current, extraCanvas.current];
            const state = stage.current;
            const video = state.clip ? player.current : null;
            const frame = sample.current();
            if (renderer) {
              try {
                const movie = video && video.readyState >= 2 ? video : null;
                const beat = movie
                  ? presenterBeat(state.text, movie.currentTime, movie.duration)
                  : frame.beat;
                const body = drive(sec, beat, state.motion, state.restrained, state.commerce);
                const face = movie ?? paint(frame, sec, []);
                const canvas = renderer.render(body, face, state.commerce ? 0.722 : 1);
                for (const target of targets) target?.getContext("2d")?.drawImage(canvas, 0, 0);
              } catch {
                fallback();
              }
            }
            if (!renderer) {
              if (video) {
                for (const target of targets)
                  target?.getContext("2d")?.clearRect(0, 0, target.width, target.height);
              } else paint(frame, sec, targets);
            }
            const tick = performance.now();
            frames++;
            if (tick - fpsStart >= 1500) {
              setFps(Math.round((frames * 1000) / (tick - fpsStart)));
              fpsStart = tick;
              frames = 0;
            }
            last = now;
          }
          if (!clock.closed) raf = clock.requestAnimationFrame(refresh);
        }
        switchClock = () => {
          if (!clock.closed) clock.cancelAnimationFrame(raf);
          clock = popup && !popup.closed && document.hidden ? popup : window;
          last = -100;
          refresh(clock.performance.now());
        };
        document.addEventListener("visibilitychange", switchClock);
        switchClock();
      },
      () => {
        if (!stop) latest.current.notify("无法加载小映的实时面部素材");
      },
    );
    return () => {
      stop = true;
      renderer?.dispose();
      document.removeEventListener("visibilitychange", switchClock);
      if (!clock.closed) clock.cancelAnimationFrame(raf);
    };
  }, [active, rig, popup]);

  useEffect(() => {
    if (!voiceOn || !active) {
      if (live && (!active || s.fault)) latest.current.release(inserted);
      return;
    }
    let disposed = false;
    const cancel = liveSpeech(text, {
      repeat: !!s.line?.repeat && live,
      frame: (read) => {
        sample.current = read;
      },
      caption: (line, { index, count, round }) => {
        if (disposed) return;
        speaking({ id: inserted, text: line, index, count, round });
        setCaption({ id: inserted, line });
      },
      done: (error) => {
        if (disposed) return;
        if (error) latest.current.notify(error);
        latest.current.release(inserted);
      },
    });
    const hide = () => {
      cancel();
      latest.current.release(inserted);
    };
    window.addEventListener("pagehide", hide);
    return () => {
      disposed = true;
      window.removeEventListener("pagehide", hide);
      cancel();
    };
  }, [text, voiceOn, active, live, inserted, s.fault, speaking]);
  useEffect(() => {
    window.speechSynthesis?.getVoices();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!popup) return;
    const close = () => setPopup(null);
    const cleanup = () => popup.close();
    popup.addEventListener("pagehide", close);
    window.addEventListener("pagehide", cleanup);
    return () => {
      popup.removeEventListener("pagehide", close);
      window.removeEventListener("pagehide", cleanup);
      cleanup();
    };
  }, [popup]);
  function openWindow() {
    if (popup && !popup.closed) {
      popup.focus();
      return;
    }
    const w = window.open("", "_blank", "popup,width=405,height=720");
    if (!w) {
      notify("浏览器拦截了独立窗口，已放大预览");
      setExpanded(true);
      return;
    }
    w.document.title = "映作 · 模拟试播预览";
    document
      .querySelectorAll('style, link[rel="stylesheet"]')
      .forEach((el) => w.document.head.appendChild(el.cloneNode(true)));
    w.document.body.className = "popup";
    setPopup(w);
  }
  function screen(clean: boolean) {
    return (
      <div className={"screen" + (clean ? " clean" : "") + (shop && rig ? " retail" : "")}>
        {shop && rig && <Sign shop={shop} />}
        <div className="portrait" role="img" aria-label={"数字人主播 " + (pose || "小映")} />
        {clip && (
          <video
            className="presenter-film"
            ref={clean ? mirror : player}
            src={clip}
            muted={clean || !sound}
            playsInline
            autoPlay={clean}
            aria-label="小映口型演示"
            onLoadedMetadata={clean ? syncMirror : undefined}
            onTimeUpdate={
              clean
                ? undefined
                : (e) => {
                    setPosition(e.currentTarget.currentTime);
                    syncMirror();
                  }
            }
            onEnded={clean ? undefined : inserted ? () => release(inserted) : next}
            onError={() => {
              if (localClip) {
                release(inserted);
                return notify("无法播放所选视频，请选择 H.264 格式的 MP4");
              }
              setUnavailable(true);
              notify("口型视频不可用，已切换至图片预览");
            }}
          />
        )}
        {rig && (
          <canvas
            aria-label="小映实时口型"
            className="live-face"
            width={940}
            height={1672}
            ref={clean ? extraCanvas : mainCanvas}
          />
        )}
        <div className="screen-top">
          {!clean && (
            <div className="viewers">
              <strong>
                <Wave small />
                {s.end ? "结束" : "试播中"}
              </strong>
              <span>
                <Eye size={14} />
                {s.end ? "0" : "1,286"}
              </span>
            </div>
          )}
          <span className="ai-label">AI 合成内容</span>
        </div>
        {s.fault && (
          <div className="fault">
            <Wifi size={19} />
            {s.fault.name}，正在重连…
          </div>
        )}
        {s.end && <div className="fault">试播已结束</div>}
        {sub && !!said && !waiting && !localClip && (
          <div className="subtitles" key={said}>
            <span>{said}</span>
          </div>
        )}
        {!clean && (
          <div className="video-buttons">
            {live ? (
              <button className="sound-on" aria-label="立即停止" onClick={() => release(inserted)}>
                <Square size={12} fill="currentColor" />
                停止
              </button>
            ) : waiting && rig ? (
              <span className="voice-ready">等待口播</span>
            ) : (
              <button
                aria-label={sound ? "静音" : clip ? "播放原声" : "开启本机语音试听"}
                title={sound ? "静音" : clip ? "从当前句开头播放原声" : "开启本机语音试听"}
                className={!sound && clip ? "sound-on" : ""}
                onClick={audioToggle}
              >
                {sound ? <Volume2 /> : <VolumeX />}
                {!sound && clip && <span>播放原声</span>}
              </button>
            )}
            <button
              className={sub ? "" : "inactive"}
              title={sub ? "关闭字幕" : "显示字幕"}
              aria-label="切换字幕"
              aria-pressed={sub}
              onClick={() => setSub(!sub)}
            >
              <Captions />
            </button>
            <button
              title="放大预览"
              aria-label={expanded ? "缩小预览" : "放大预览"}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Minimize /> : <Maximize />}
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <section className="panel preview">
      <div className="panel-head">
        <h2>
          <MonitorPlay />
          直播预览
        </h2>
        <VideoLibrary
          onOpen={() => {
            setSound(false);
            if (live) release(inserted);
          }}
        />
        <button className="text-btn" onClick={openWindow}>
          <PanelsTopLeft size={15} />
          独立窗口
        </button>
      </div>
      <div className={"frame" + (expanded ? " expanded" : "")}>
        {expanded && (
          <button className="close-preview icon" aria-label="关闭大图" onClick={() => setExpanded(false)}>
            <X />
          </button>
        )}
        {screen(false)}
      </div>
      <div className="quality">
        <span className={s.fault ? "red" : s.end ? "" : "green"}>
          <Signal size={17} strokeWidth={3} />
          {s.end ? "已结束" : s.fault ? "重连中" : "本机试播"}
        </span>
        {studioVoice && (
          <ShopPanel shop={shop} apply={apply} active={active && rig && !s.manual} notify={notify} />
        )}
        <i />
        <span>{rig ? (fps ? fps + " FPS" : "加载中") : localClip ? "MP4" : "—"}</span>
        {!shop && (
          <>
            <i />
            <span>
              {rig && (live || waiting || voiceOn)
                ? studioVoice
                  ? "实时口型"
                  : "估算口型"
                : s.fault || waiting
                  ? "—"
                  : localClip
                    ? "本地成片"
                    : clip
                      ? "口型已合成"
                      : presenterReady
                        ? "静态预览"
                        : "42 ms"}
            </span>
          </>
        )}
      </div>
      {popup && !popup.closed && createPortal(screen(true), popup.document.body)}
    </section>
  );
}
