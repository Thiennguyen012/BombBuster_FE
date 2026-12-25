"use client";

import React from "react";
import { useGameStore } from "../../../store/gameStore";
import {
  SE_DEFAULT_OPTIONS,
  type SEOptions,
} from "../../../lib/games/side-effect/types";

/** Tổng số lá Gia Vị trong bộ bài (khớp spice trong be/.../data/cards.json). */
export const SE_MAX_SPICE = 6;
const TURN_CHOICES = [30, 45, 60, 90, 120];

/** Panel phòng chờ: host chỉnh luật phòng, người khác chỉ xem. */
export default function SeRoomPanel() {
  const room = useGameStore((state) => state.room);
  const isHost = useGameStore((state) => state.isHost);
  const setRoomOptions = useGameStore((state) => state.setRoomOptions);
  const options: SEOptions = {
    ...SE_DEFAULT_OPTIONS,
    ...((room?.options ?? {}) as Partial<SEOptions>),
  };
  const players = room?.players ?? [];
  const change = (patch: Partial<SEOptions>) =>
    void setRoomOptions({ ...options, ...patch });
  const select =
    "rounded-lg border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white disabled:opacity-60";

  return (
    <section
      className="wr-panel flex flex-col gap-4 rounded-2xl border border-slate-800/90 bg-[#0d1926] p-5 shadow-2xl"
      data-testid="se-room-panel"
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
        Từ 2 đến 8 người. Ai chữa khỏi hết Bệnh Lý của mình trước thì thắng,
        nhưng Thuốc nào cũng có tác dụng phụ.
      </p>

      <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <span>Ai vừa gặp ác mộng? (đi đầu)</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.firstPlayer ?? ""}
          onChange={(event) =>
            change({ firstPlayer: event.target.value || null })
          }
        >
          <option value="">Ngẫu nhiên</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nickname}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <span>Lá Gia Vị (Chẩn Đoán Sai, Kháng Thuốc)</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.spiceCards ?? "all"}
          onChange={(event) =>
            change({
              spiceCards:
                event.target.value === "all"
                  ? null
                  : Number(event.target.value),
            })
          }
        >
          <option value="all">Toàn bộ ({SE_MAX_SPICE} lá)</option>
          {Array.from({ length: SE_MAX_SPICE }, (_, n) => (
            <option key={n} value={n}>
              {n} lá
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
        <span>Thời gian mỗi lượt</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.turnSeconds}
          onChange={(event) =>
            change({ turnSeconds: Number(event.target.value) })
          }
        >
          {TURN_CHOICES.map((s) => (
            <option key={s} value={s}>
              {s} giây
            </option>
          ))}
        </select>
      </label>

      <p className="text-xs text-slate-500">
        Hết giờ lượt sẽ tự kết thúc lượt. Thay đổi luật sẽ bỏ trạng thái sẵn
        sàng.
      </p>
    </section>
  );
}
