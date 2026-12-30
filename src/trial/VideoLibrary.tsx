import { useState } from "react";
import { ArrowLeft, ArrowRight, Film, Play } from "lucide-react";
import { Modal } from "./ui";

interface Clip {
  name: string;
  src: string;
  category: string;
  duration: number;
  question: string;
}
const clips: Clip[] = JSON.parse(document.getElementById("trial-clips")?.textContent || "[]");
const groups = [...new Set(clips.map((c) => c.category))];

export default function VideoLibrary({ onOpen }: { onOpen: () => void }) {
  const [current, select] = useState<number | null>(null);
  const [group, setGroup] = useState(groups[0]);
  const [last, remember] = useState(0);
  const [error, report] = useState(false);
  const play = (i: number) => {
    select(i);
    remember(i);
    setGroup(clips[i].category);
    report(false);
  };
  if (!clips.length) return null;
  return (
    <>
      <button
        className="text-btn purple film-trigger"
        onClick={() => {
          onOpen();
          play(last);
        }}
      >
        <Film size={16} />
        片库 {clips.length}
      </button>
      {current !== null && (
        <Modal title="试播片库" close={() => select(null)}>
          <div className="video-library">
            <div className="movie-player">
              <video
                controls
                playsInline
                autoPlay
                key={current}
                src={clips[current].src}
                aria-label={clips[current].name}
                onError={() => report(true)}
              />
              {error && <p>找不到视频，请将导播台和「竖屏短片」文件夹放在一起。</p>}
            </div>
            <div className="movie-select">
              <div className="movie-groups">
                {groups.map((g) => (
                  <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
                    {g}
                  </button>
                ))}
              </div>
              <div className="scroll movie-list">
                {clips.map((clip, i) =>
                  clip.category !== group ? null : (
                    <button
                      key={clip.src}
                      aria-pressed={i === current}
                      onClick={() => {
                        if (i === current) {
                          const v = document.querySelector<HTMLVideoElement>(".movie-player video");
                          if (v) {
                            v.currentTime = 0;
                            void v.play();
                          }
                        } else play(i);
                      }}
                    >
                      <span>{String(i + 1).padStart(2, "0")}</span>
                      <div>
                        <b>{clip.name}</b>
                        <small>{clip.question}</small>
                      </div>
                      <time>{Math.round(clip.duration)} 秒</time>
                      <Play size={14} fill="currentColor" />
                    </button>
                  ),
                )}
              </div>
              <div className="split movie-foot">
                <button className="text-btn" onClick={() => play((current + clips.length - 1) % clips.length)}>
                  <ArrowLeft size={15} />
                  上一条
                </button>
                <span>
                  {current + 1} / {clips.length}
                </span>
                <button className="text-btn" onClick={() => play((current + 1) % clips.length)}>
                  下一条
                  <ArrowRight size={15} />
                </button>
              </div>
              <p className="library-note">片库回放不计入试播日志。画面为场景演示，配音与交接均为模拟。</p>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
