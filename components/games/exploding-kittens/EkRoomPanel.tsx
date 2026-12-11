"use client";

import React from "react";
import { useGameStore } from "../../../store/gameStore";
import {
  EK_DEFAULT_OPTIONS,
  type EKOptions,
} from "../../../lib/games/exploding-kittens/types";

const TURN_CHOICES = [30000, 45000, 60000, 90000];
const REACTION_CHOICES = [5000, 10000, 15000, 20000, 30000];

/** Panel phòng chờ của Exploding Kitten: host chỉnh luật phòng, người khác chỉ xem. */
export default function EkRoomPanel() {
  const room = useGameStore((state) => state.room);
  const isHost = useGameStore((state) => state.isHost);
  const setRoomOptions = useGameStore((state) => state.setRoomOptions);
  const options: EKOptions = {
    ...EK_DEFAULT_OPTIONS,
    ...((room?.options ?? {}) as Partial<EKOptions>),
  };
  const playerCount = room?.players.length ?? 0;
  const fastEffective = options.fastVariant ?? playerCount <= 3;
  const change = (patch: Partial<EKOptions>) =>
    void setRoomOptions({ ...options, ...patch });
  const select =
    "rounded-lg border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white disabled:opacity-60";

  return (
    <section
      className="wr-panel wr-ek flex flex-col gap-4 rounded-2xl border border-slate-800/90 bg-[#0d1926] p-5 shadow-2xl"
      data-testid="ek-room-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-white">Luật phòng</h2>
        {!isHost && (
          <span className="text-xs text-slate-400">
            Chỉ chủ phòng chỉnh được
          </span>
        )}
      </div>
      <p className="text-sm text-slate-300">
        Từ 2 đến 5 người. Ai rút trúng Mèo Nổ mà không có Defuse thì bị loại.
        Người cuối cùng còn sống thắng.
      </p>

      <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <span>
          Chơi nhanh{" "}
          <span className="text-xs text-slate-400">
            Bỏ khoảng 1/3 bộ bài. Đang {fastEffective ? "bật" : "tắt"}.
          </span>
        </span>
        <select
          className={select}
          disabled={!isHost}
          value={
            options.fastVariant === null ? "auto" : String(options.fastVariant)
          }
          onChange={(event) =>
            change({
              fastVariant:
                event.target.value === "auto"
                  ? null
                  : event.target.value === "true",
            })
          }
        >
          <option value="auto">Tự động, bật khi có 2 hoặc 3 người</option>
          <option value="true">Bật</option>
          <option value="false">Tắt</option>
        </select>
      </label>

      <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <span>Combo đôi / bộ ba</span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-amber-400"
          disabled={!isHost}
          checked={options.combosEnabled}
          onChange={(event) => change({ combosEnabled: event.target.checked })}
        />
      </label>

      <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <span title="Khi có người đánh bài, lần lượt từng người có bấy nhiêu thời gian để Đồng ý hoặc Nope.">
          Thời gian Đồng ý / Nope
        </span>
        <select
          className={select}
          disabled={!isHost}
          value={options.reactionTurnMs}
          onChange={(event) =>
            change({ reactionTurnMs: Number(event.target.value) })
          }
          aria-label="Thời gian Đồng ý / Nope mỗi người"
        >
          {REACTION_CHOICES.map((ms) => (
            <option key={ms} value={ms}>
              {ms / 1000} giây / người
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <span>Thời gian mỗi lượt</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.turnTimeoutMs}
          onChange={(event) =>
            change({ turnTimeoutMs: Number(event.target.value) })
          }
        >
          {TURN_CHOICES.map((ms) => (
            <option key={ms} value={ms}>
              {ms / 1000} giây
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-slate-500">
        Hết giờ lượt sẽ tự rút bài. Thay đổi luật sẽ bỏ trạng thái sẵn sàng.
      </p>
    </section>
  );
}
