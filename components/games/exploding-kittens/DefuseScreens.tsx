"use client";

import React, { useState } from "react";
import { CardView } from "./CardView";

const secondsOf = (remaining: number | null) =>
  remaining === null ? null : Math.max(0, Math.ceil(remaining / 1000));

/**
 * Mình vừa rút trúng Exploding Kitten và còn Defuse: phủ lên khu giữa bàn (tay bài vẫn thấy
 * bên dưới), hỏi dùng Defuse hay chấp nhận nổ.
 */
export function DefusePrompt({
  defuseCount,
  remaining,
  onDefuse,
  onExplode,
}: {
  defuseCount: number;
  remaining: number | null;
  onDefuse: () => void;
  onExplode: () => void;
}) {
  const secs = secondsOf(remaining);
  return (
    <div
      className="ek-defuse-stage is-danger"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ek-defuse-title"
      data-testid="ek-defuse-prompt"
    >
      <div className="ek-defuse-kitten">
        <CardView cardId="EXPLODING_KITTEN_01" size="xl" zoomable={false} />
      </div>
      <h2 id="ek-defuse-title" className="ek-defuse-title">
        BẠN RÚT TRÚNG MÈO NỔ!
      </h2>
      <p className="text-sm text-slate-200">
        Bạn đang có <b className="text-emerald-300">{defuseCount} Defuse</b>.
        Dùng nó để gỡ bom?
      </p>
      <div className="mt-1 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          autoFocus
          onClick={onDefuse}
          className="min-w-[180px] rounded-xl bg-emerald-500 px-6 py-3 font-black text-slate-950 shadow-lg shadow-emerald-900/40 hover:brightness-110"
        >
          Có · dùng Defuse
        </button>
        <button
          type="button"
          onClick={onExplode}
          className="min-w-[180px] rounded-xl border border-red-500/60 bg-red-950/70 px-6 py-3 font-bold text-red-200 hover:bg-red-900/70"
        >
          Không · chấp nhận nổ
        </button>
      </div>
      {secs !== null && (
        <p className="text-xs text-slate-300">
          Còn {secs}s · hết giờ sẽ tự động dùng Defuse
        </p>
      )}
    </div>
  );
}

/** Mô tả độ nguy hiểm của vị trí (1 = trên cùng). */
function hintOf(spot: number, slots: number) {
  if (spot === 1) return "người kế tiếp rút trúng ngay!";
  if (spot === slots) return "nằm dưới đáy chồng.";
  if (spot <= 3) return "rất gần, người sau dễ rút trúng.";
  return "khó đoán.";
}

/**
 * Đã dùng Defuse: chọn vị trí nhét Exploding Kitten lại vào chồng rút. position gửi lên server
 * tính từ 0 (0 = trên cùng); hiển thị cho người chơi tính từ 1.
 */
export function KittenPlacement({
  pileSize,
  remaining,
  onPlace,
}: {
  pileSize: number;
  remaining: number | null;
  onPlace: (position: number) => void;
}) {
  // Có pileSize + 1 chỗ để nhét (trên cùng … dưới cùng).
  const slots = pileSize + 1;
  const [position, setPosition] = useState(0);
  const spot = position + 1;
  const secs = secondsOf(remaining);
  const quick: { label: string; value: number }[] = [
    { label: "Trên cùng", value: 0 },
    { label: "Thứ 2", value: 1 },
    { label: "Thứ 3", value: 2 },
    { label: "Giữa", value: Math.floor(pileSize / 2) },
    { label: "Dưới cùng", value: pileSize },
  ];
  return (
    <div
      className="ek-defuse-stage is-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ek-place-title"
      data-testid="ek-kitten-placement"
    >
      <div className="flex w-full max-w-[860px] flex-wrap items-center justify-center gap-6 md:flex-nowrap">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="relative h-[170px] w-[190px]">
            <div className="absolute left-2 top-3 -rotate-12">
              <CardView
                cardId="EXPLODING_KITTEN_01"
                size="lg"
                zoomable={false}
              />
            </div>
            <div className="absolute right-2 top-0 rotate-6 shadow-[0_0_24px_rgba(52,211,153,.45)]">
              <CardView cardId="DEFUSE_01" size="lg" zoomable={false} />
            </div>
          </div>
          <h2 className="mt-2 text-3xl font-black tracking-wide text-emerald-400">
            ĐÃ GỠ BOM!
          </h2>
          <p className="max-w-[260px] text-sm text-slate-300">
            Bạn rút trúng Mèo Nổ và dùng Defuse. Giờ hãy giấu nó lại vào chồng
            rút.
          </p>
        </div>

        <div className="w-full max-w-[420px] rounded-2xl border border-slate-700 bg-[#0d1620]/95 p-4 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <h3 id="ek-place-title" className="font-black text-white">
              Đặt Mèo Nổ vào chồng rút
            </h3>
            {secs !== null && (
              <span className="rounded-full border border-amber-400/70 px-2 py-0.5 text-xs font-black text-amber-300">
                {secs}s
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Vị trí là bí mật — người khác chỉ thấy bạn đã đặt lại.
          </p>

          {/* Chồng rút nhìn ngang: mỗi vạch là một chỗ có thể nhét, bấm để chọn. */}
          <div className="relative mt-6" data-testid="ek-place-pile">
            <div className="flex h-12 items-stretch gap-px rounded-md bg-black/40 p-1">
              {Array.from({ length: slots }).map((_, index) => (
                <button
                  key={index}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  onClick={() => setPosition(index)}
                  className={`relative min-w-0 flex-1 rounded-[2px] ${
                    index === position
                      ? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,.8)]"
                      : "bg-red-800/80 hover:bg-red-600"
                  }`}
                />
              ))}
            </div>
            <span
              className="absolute -top-5 -translate-x-1/2 rounded bg-red-600 px-1.5 text-[11px] font-black text-white"
              style={{ left: `${((position + 0.5) / slots) * 100}%` }}
            >
              #{spot}
            </span>
          </div>
          <div className="mt-1 flex justify-between text-[10px] font-bold uppercase tracking-wide text-slate-500">
            <span>↑ Trên cùng (rút trước)</span>
            <span>Dưới cùng</span>
          </div>

          <label className="mt-3 block text-xs text-slate-400">
            Kéo để chọn vị trí (1 = trên cùng, {slots} = dưới cùng)
            <input
              type="range"
              min={0}
              max={pileSize}
              value={position}
              onChange={(event) => setPosition(Number(event.target.value))}
              className="mt-1 w-full accent-amber-400"
              aria-label="Vị trí đặt Exploding Kitten"
            />
          </label>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {quick.map((choice) => (
              <button
                key={choice.label}
                type="button"
                disabled={choice.value > pileSize}
                onClick={() => setPosition(choice.value)}
                className={`rounded-lg border px-2 py-2 text-sm font-bold disabled:opacity-30 ${
                  position === choice.value
                    ? "border-amber-400 bg-amber-400/15 text-amber-200"
                    : "border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-700"
                }`}
              >
                {choice.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                setPosition(Math.floor(Math.random() * (pileSize + 1)))
              }
              className="rounded-lg border border-slate-700 bg-slate-800/70 px-2 py-2 text-sm font-bold text-slate-200 hover:bg-slate-700"
            >
              Ngẫu nhiên
            </button>
          </div>

          <p
            className="mt-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
            data-testid="ek-place-hint"
          >
            Nằm ở vị trí #{spot} / {slots} · {hintOf(spot, slots)}
          </p>
          <button
            type="button"
            onClick={() => onPlace(position)}
            className="mt-3 w-full rounded-xl bg-orange-400 px-4 py-3 font-black text-slate-950 hover:brightness-110"
          >
            Đặt vào vị trí #{spot}
          </button>
        </div>
      </div>
    </div>
  );
}
