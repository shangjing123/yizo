import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 40 40" width="37" height="37" aria-hidden="true">
        <defs>
          <linearGradient id="mark" x1="0" x2=".86" y1=".1" y2="1">
            <stop stopColor="#9b7aff" />
            <stop offset="1" stopColor="#5531ec" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="12" fill="url(#mark)" />
        <path
          d="M9.5 17v7M15 11v18M21 14.4v11.2M26.6 17.1v5.8M32 19.7v.6"
          stroke="white"
          strokeWidth="3.15"
          strokeLinecap="round"
        />
      </svg>
      映作
    </div>
  );
}
export function Channel() {
  const path =
    "M16.7 5h4.7c.3 3.2 2.5 5.6 5.8 5.8v4.6a12 12 0 0 1-5.9-1.7v8a7.8 7.8 0 1 1-8.8-7.8v4.7a3.23 3.23 0 1 0 4.2 3.1Z";
  return (
    <svg className="channel" role="img" aria-label="抖音" viewBox="0 0 34 34" width="29">
      <rect width="34" height="34" rx="9" fill="#171720" />
      <path d={path} fill="#00f3ed" transform="translate(-1.2 -1.1)" />
      <path d={path} fill="#ff2255" transform="translate(1.2 1.1)" />
      <path d={path} fill="#fff" />
    </svg>
  );
}
export function Avatar({ index }: { index: number }) {
  return (
    <span
      aria-hidden
      className="avatar"
      style={{ backgroundPosition: (index % 3) * 50 + "% " + Math.floor(index / 3) * 50 + "%" }}
    />
  );
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-inner">
        <div className="split">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="关闭">
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Wave({ small = false }: { small?: boolean }) {
  const bars = [5, 11, 19, 10, 6, 15, 24, 32, 17, 9, 5, 10, 22, 14, 8, 4, 11, 23, 30, 21, 12, 6, 11, 15, 9, 5];
  return (
    <span className={"wave" + (small ? " mini" : "")} aria-hidden>
      {bars.slice(0, small ? 4 : bars.length).map((h, i) => (
        <i
          key={i}
          style={{
            height: small ? h * 0.76 : h,
            animationDelay: -(i % 7) * 0.14 + "s",
            animationDuration: 0.6 + (i % 5) * 0.13 + "s",
          }}
        />
      ))}
    </span>
  );
}
