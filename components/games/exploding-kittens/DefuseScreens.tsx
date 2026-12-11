"use client";

import React, { useState } from "react";
import { CardView } from "./CardView";
import { FuseTimer } from "./Fuse";

const secondsOf = (remaining: number | null) =>
  remaining === null ? null : Math.max(0, Math.ceil(remaining / 1000));

/**
 * Mình vừa rút trúng Exploding Kitten và còn Defuse: phủ tối cả bàn, hộp thoại ở giữa
 * (lá Mèo Nổ bên trái, câu hỏi + nút + đồng hồ bên phải) hỏi dùng Defuse hay chấp nhận nổ.
 */
export function DefusePrompt({
  kittenId,
  defuseCount,
  remaining,
  total,
  onDefuse,
  onExplode,
}: {
  kittenId: string;
  defuseCount: number;
  remaining: number | null;
  total: number;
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
      <div className="ek-defuse-panel">
        <div className="ek-defuse-kitten">
          <CardView cardId={kittenId} size="xl" zoomable={false} />
        </div>
        <div className="ek-defuse-body">
          <div>
            <h2 id="ek-defuse-title" className="ek-defuse-title">
              Bạn rút trúng Mèo Nổ
            </h2>
            <p className="mt-1.5 text-sm text-slate-300 phone:mt-1 phone:text-xs">
              Bạn đang có{" "}
              <b className="font-semibold text-[#4cc38a]">
                {defuseCount} Defuse
              </b>
              . Dùng nó để gỡ bom?
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 phone:gap-2">
            <button
              type="button"
              autoFocus
              onClick={onDefuse}
              className="h-11 rounded-[10px] bg-[#4cc38a] px-4 font-semibold text-[#0b1a13] transition-[filter] duration-150 hover:brightness-110 phone:h-9 phone:text-sm"
            >
              Dùng Defuse
            </button>
            <button
              type="button"
              onClick={onExplode}
              className="h-11 rounded-[10px] border border-[#e5484d]/50 bg-transparent px-4 font-medium text-[#f2a5a6] transition-colors duration-150 hover:bg-[#e5484d]/10 phone:h-9 phone:text-sm"
            >
              Chấp nhận nổ
            </button>
          </div>
          {secs !== null && (
            <div className="flex flex-col gap-1">
              <FuseTimer remaining={remaining} total={total} />
              <p className="text-xs text-slate-500 phone:text-[11px]">
                Hết giờ sẽ tự dùng Defuse.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Mô tả độ nguy hiểm của vị trí (1 = trên cùng). */
function hintOf(spot: number, slots: number) {
  if (spot === 1) return "người kế tiếp rút trúng ngay.";
  if (spot === slots) return "nằm dưới đáy chồng.";
  if (spot <= 3) return "rất gần, người sau dễ rút trúng.";
  return "khó đoán.";
}

/**
 * Đã dùng Defuse: chọn vị trí nhét Exploding Kitten lại vào chồng rút. position gửi lên server
 * tính từ 0 (0 = trên cùng); hiển thị cho người chơi tính từ 1.
 */
export function KittenPlacement({
  kittenId,
  pileSize,
  remaining,
  total,
  onPlace,
}: {
  kittenId: string;
  pileSize: number;
  remaining: number | null;
  total: number;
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
      className="ek-defuse-stage ek-place-stage is-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ek-place-title"
      data-testid="ek-kitten-placement"
    >
      <div className="flex w-full max-w-[860px] flex-wrap items-center justify-center gap-6 md:flex-nowrap phone:h-full phone:flex-nowrap phone:items-stretch">
        <div className="flex flex-col items-center gap-2 text-center phone:hidden">
          <div className="relative h-[170px] w-[190px]">
            <div className="absolute left-2 top-3 -rotate-12">
              <CardView cardId={kittenId} size="lg" zoomable={false} />
            </div>
            <div className="absolute right-2 top-0 rotate-6">
              <CardView cardId="DEFUSE_01" size="lg" zoomable={false} />
            </div>
          </div>
          <h2 className="mt-2 text-2xl font-semibold text-[#4cc38a]">
            Đã gỡ bom
          </h2>
          <p className="max-w-[260px] text-sm text-slate-300">
            Bạn rút trúng Mèo Nổ và đã dùng Defuse. Giờ hãy đặt Mèo Nổ lại vào
            chồng rút.
          </p>
        </div>

        <div className="ek-scroll w-full max-w-[420px] rounded-2xl border border-white/10 bg-[#111916]/95 p-4 shadow-2xl shadow-black/50 phone:max-w-none phone:overflow-y-auto phone:p-3 phone:pt-2">
          <div className="flex items-center justify-between gap-3">
            {/* Điện thoại: phần minh hoạ bên trái bị ẩn, thay bằng tiêu đề gọn. */}
            <div
              className="hidden shrink-0 -space-x-3 phone:flex"
              aria-hidden="true"
            >
              <CardView cardId={kittenId} size="xs" zoomable={false} />
              <CardView cardId="DEFUSE_01" size="xs" zoomable={false} />
            </div>
            <h3
              id="ek-place-title"
              className="font-semibold text-white phone:mr-auto phone:text-sm"
            >
              <span className="hidden text-base text-[#4cc38a] phone:block">
                Đã gỡ bom
              </span>
              Đặt Mèo Nổ vào chồng rút
            </h3>
            {secs !== null && (
              <FuseTimer
                remaining={remaining}
                total={total}
                className="w-[96px] shrink-0"
              />
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400 phone:hidden">
            Vị trí là bí mật. Người khác chỉ thấy bạn đã đặt lại.
          </p>

          {/* Chồng rút nhìn ngang: mỗi vạch là một chỗ có thể nhét, bấm để chọn. */}
          <div className="relative mt-6 phone:mt-5" data-testid="ek-place-pile">
            <div className="flex h-12 items-stretch gap-px rounded-md bg-black/40 p-1 phone:h-9">
              {Array.from({ length: slots }).map((_, index) => (
                <button
                  key={index}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  onClick={() => setPosition(index)}
                  className={`relative min-w-0 flex-1 rounded-[2px] ${
                    index === position
                      ? "bg-orange-400"
                      : "bg-[#5a2422] hover:bg-[#7a3330]"
                  }`}
                />
              ))}
            </div>
            <span
              className="absolute -top-5 -translate-x-1/2 rounded-md bg-orange-400 px-1.5 text-xs font-semibold tabular-nums text-[#1a0f06]"
              style={{ left: `${((position + 0.5) / slots) * 100}%` }}
            >
              #{spot}
            </span>
          </div>
          <div className="mt-1 flex justify-between text-xs text-slate-500">
            <span>Trên cùng, rút trước</span>
            <span>Dưới cùng</span>
          </div>

          <label className="mt-3 block text-xs text-slate-400 phone:mt-1">
            <span className="phone:sr-only">
              Kéo để chọn vị trí. Vị trí 1 là trên cùng, vị trí {slots} là dưới
              cùng.
            </span>
            <input
              type="range"
              min={0}
              max={pileSize}
              value={position}
              onChange={(event) => setPosition(Number(event.target.value))}
              className="mt-1 w-full accent-orange-400"
              aria-label="Vị trí đặt Mèo Nổ"
            />
          </label>

          <div className="mt-3 grid grid-cols-3 gap-2 phone:mt-1.5 phone:gap-1.5">
            {quick.map((choice) => (
              <button
                key={choice.label}
                type="button"
                disabled={choice.value > pileSize}
                onClick={() => setPosition(choice.value)}
                className={`h-9 rounded-lg border px-2 text-sm font-medium transition-colors duration-150 phone:h-8 phone:text-xs disabled:opacity-30 ${
                  position === choice.value
                    ? "border-orange-400/70 bg-orange-400/10 text-orange-200"
                    : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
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
              className="h-9 rounded-lg border border-white/10 bg-white/5 px-2 text-sm font-medium text-slate-200 transition-colors duration-150 hover:bg-white/10 phone:h-8 phone:text-xs"
            >
              Ngẫu nhiên
            </button>
          </div>

          <p
            className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-300 phone:mt-2 phone:py-1.5"
            data-testid="ek-place-hint"
          >
            Nằm ở vị trí #{spot} / {slots} · {hintOf(spot, slots)}
          </p>
          <button
            type="button"
            onClick={() => onPlace(position)}
            className="mt-3 h-12 w-full rounded-[10px] bg-orange-400 px-4 font-semibold text-[#1a0f06] transition-[filter] duration-150 hover:brightness-110 phone:mt-2 phone:h-10"
          >
            Đặt vào vị trí #{spot}
          </button>
        </div>
      </div>
    </div>
  );
}
