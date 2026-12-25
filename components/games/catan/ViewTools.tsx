"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  QUALITY_LABEL,
  type Quality,
  type QualityPref,
  type View3DSettings,
} from "../../../lib/games/catan/3d/settings";
import {
  CINE_PREF_LABEL,
  type CinePref,
} from "../../../lib/games/catan/3d/cinematic";
import {
  ROBBER_PREF_LABEL,
  type RobberPref,
} from "../../../lib/games/catan/3d/robberCinematic";

const PREFS: QualityPref[] = ["low", "medium", "high", "auto"];
const CINE_PREFS: CinePref[] = ["all", "mine", "off"];
const ROBBER_PREFS: RobberPref[] = ["all", "affected", "off"];

/**
 * Nút chuyển bàn 2D ⇄ 3D (lưu localStorage) và, khi đang ở 3D: camera về góc mặc định, nhìn từ
 * trên xuống, cài đặt đồ hoạ (Thấp / Trung bình / Cao / Tự động) + 2 công tắc + phim xây dựng.
 */
export default function ViewTools({
  settings,
  update,
  active3d,
  level,
  onCamera,
  onPreload3d,
}: {
  settings: View3DSettings;
  update: (patch: Partial<View3DSettings>) => void;
  /** Bàn 3D đang hiện (đã tải xong). */
  active3d: boolean;
  /** Mức đang chạy (chế độ Tự động có thể khác lựa chọn). */
  level: Quality | null;
  onCamera: (kind: "reset" | "top") => void;
  /** Tải sẵn gói 3D khi người dùng sắp bấm sang 3D (rê chuột / chạm / focus nút). */
  onPreload3d?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const is3d = settings.mode === "3d";

  // Phím C bật / tắt chế độ rõ ràng khi đang xem 3D (bỏ qua khi đang gõ chữ).
  const clarity = settings.clarity;
  useEffect(() => {
    if (!active3d) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "c" && e.key !== "C") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      )
        return;
      update({ clarity: !clarity });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active3d, clarity, update]);

  return (
    <div
      ref={box}
      className={`ct-view-tools ${active3d ? "is-3d" : ""}`}
      role="group"
      aria-label="Chế độ xem bàn"
    >
      <button
        type="button"
        className="ct-view-btn is-mode"
        onClick={() => {
          setOpen(false);
          update({ mode: is3d ? "2d" : "3d" });
        }}
        aria-pressed={is3d}
        title={is3d ? "Về bàn 2D" : "Xem bàn 3D"}
        data-testid="ct-view-toggle"
        onPointerEnter={is3d ? undefined : onPreload3d}
        onFocus={is3d ? undefined : onPreload3d}
      >
        {is3d ? "2D" : "3D"}
      </button>
      {active3d && (
        <>
          <button
            type="button"
            className="ct-view-btn"
            onClick={() => onCamera("reset")}
            title="Về góc nhìn mặc định"
            aria-label="Về góc nhìn mặc định"
            data-testid="ct-cam-reset"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className="ct-view-btn"
            onClick={() => onCamera("top")}
            title="Nhìn từ trên xuống"
            aria-label="Nhìn từ trên xuống"
            data-testid="ct-cam-top"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M12 3v7m0 0-3-3m3 3 3-3M5 14l7 4 7-4-7-4z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className={`ct-view-btn ${clarity ? "is-on" : ""}`}
            onClick={() => update({ clarity: !clarity })}
            aria-pressed={clarity}
            title="Chế độ rõ ràng (phím C): ẩn bớt chi tiết trang trí"
            aria-label="Chế độ rõ ràng"
            aria-keyshortcuts="C"
            data-testid="ct-clarity"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className={`ct-view-btn ${open ? "is-open" : ""}`}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-haspopup="dialog"
            title="Cài đặt đồ hoạ"
            aria-label="Cài đặt đồ hoạ"
            data-testid="ct-gfx-settings"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </>
      )}
      {open && active3d && (
        <div
          className="ct-gfx-panel"
          role="dialog"
          aria-label="Cài đặt đồ hoạ 3D"
        >
          <b>Chất lượng đồ hoạ</b>
          <div className="ct-gfx-levels" role="radiogroup">
            {PREFS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={settings.quality === p}
                className={settings.quality === p ? "is-on" : ""}
                onClick={() => update({ quality: p })}
                data-testid={`ct-gfx-${p}`}
              >
                {QUALITY_LABEL[p]}
              </button>
            ))}
          </div>
          {settings.quality === "auto" && level && (
            <small>Đang dùng: {QUALITY_LABEL[level]}</small>
          )}
          <label className="ct-gfx-switch">
            <input
              type="checkbox"
              checked={settings.ambient}
              onChange={(e) => update({ ambient: e.target.checked })}
            />
            <span>Hiệu ứng môi trường</span>
          </label>
          <label className="ct-gfx-switch">
            <input
              type="checkbox"
              checked={settings.autoCamera}
              onChange={(e) => update({ autoCamera: e.target.checked })}
            />
            <span>Camera tự động</span>
          </label>
          <label className="ct-gfx-switch">
            <input
              type="checkbox"
              checked={settings.perf}
              onChange={(e) => update({ perf: e.target.checked })}
              data-testid="ct-gfx-perf"
            />
            <span>Bảng đo hiệu năng</span>
          </label>
          <b>Phim xây dựng</b>
          <div className="ct-gfx-levels is-three" role="radiogroup">
            {CINE_PREFS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={settings.cinematic === p}
                className={settings.cinematic === p ? "is-on" : ""}
                onClick={() => update({ cinematic: p })}
                data-testid={`ct-cine-${p}`}
              >
                {CINE_PREF_LABEL[p]}
              </button>
            ))}
          </div>
          <b>Phim dời Cướp</b>
          <div className="ct-gfx-levels is-three" role="radiogroup">
            {ROBBER_PREFS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={settings.robberFilm === p}
                className={settings.robberFilm === p ? "is-on" : ""}
                onClick={() => update({ robberFilm: p })}
                data-testid={`ct-robber-film-${p}`}
                title={
                  p === "affected"
                    ? "Chỉ khi ô bị chặn có công trình của bạn, hoặc bạn là người dời"
                    : undefined
                }
              >
                {ROBBER_PREF_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
