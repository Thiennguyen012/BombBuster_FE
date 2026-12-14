"use client";

import React from "react";
import { useGameStore } from "../../../store/gameStore";
import {
  CATAN_DEFAULT_OPTIONS,
  type CatanOptions,
} from "../../../lib/games/catan/types";

const VP_CHOICES = [8, 10, 12, 14];
const DISCARD_CHOICES = [7, 8, 9, 10];

/** Panel phòng chờ của : host chỉnh luật phòng, người khác chỉ xem. */
export default function CatanRoomPanel() {
  const room = useGameStore((state) => state.room);
  const isHost = useGameStore((state) => state.isHost);
  const setRoomOptions = useGameStore((state) => state.setRoomOptions);
  const options: CatanOptions = {
    ...CATAN_DEFAULT_OPTIONS,
    ...((room?.options ?? {}) as Partial<CatanOptions>),
  };
  const change = (patch: Partial<CatanOptions>) =>
    void setRoomOptions({ ...options, ...patch });
  const select =
    "rounded-lg border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white disabled:opacity-60";
  const row = "flex items-center justify-between gap-3 text-sm text-slate-200";

  return (
    <section
      className="wr-panel flex flex-col gap-4 rounded-2xl border border-slate-800/90 bg-[#0d1926] p-5 shadow-2xl"
      data-testid="catan-room-panel"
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
        Từ 2 đến 4 người (luật gốc dành cho 3–4 người). Xây làng, thành phố và
        đường; ai đủ điểm trong lượt của mình trước thì thắng.
      </p>

      <label className={row}>
        <span>Bản đồ</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.mapMode}
          onChange={(e) =>
            change({ mapMode: e.target.value as CatanOptions["mapMode"] })
          }
        >
          <option value="VARIABLE_SPIRAL">Ngẫu nhiên, số xếp xoắn ốc</option>
          <option value="RANDOM_BALANCED">
            Ngẫu nhiên cân bằng (6 và 8 không kề nhau)
          </option>
        </select>
      </label>

      <label className={row}>
        <span>Điểm để thắng</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.vpToWin}
          onChange={(e) => change({ vpToWin: Number(e.target.value) })}
        >
          {VP_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n} điểm
            </option>
          ))}
        </select>
      </label>

      <label className={row}>
        <span>Bỏ bài khi ra 7 nếu có nhiều hơn</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.discardLimit}
          onChange={(e) => change({ discardLimit: Number(e.target.value) })}
        >
          {DISCARD_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n} lá
            </option>
          ))}
        </select>
      </label>

      <label className={row}>
        <span>Tốc độ</span>
        <select
          className={select}
          disabled={!isHost}
          value={options.gameSpeed}
          onChange={(e) =>
            change({ gameSpeed: e.target.value as CatanOptions["gameSpeed"] })
          }
        >
          <option value="NORMAL">Bình thường</option>
          <option value="SLOW">Chậm (gấp đôi thời gian)</option>
          <option value="RELAXED">Thong thả (gấp ba)</option>
        </select>
      </label>

      <label className={row}>
        <span title="Kẻ cướp không được đặt cạnh nhà của người có từ 2 điểm công khai trở xuống.">
          Kẻ cướp nương tay
        </span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-amber-400"
          disabled={!isHost}
          checked={options.friendlyRobber}
          onChange={(e) => change({ friendlyRobber: e.target.checked })}
        />
      </label>

      <label className={row}>
        <span>Ẩn số lá trong ngân hàng</span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-amber-400"
          disabled={!isHost}
          checked={options.hideBankCards}
          onChange={(e) => change({ hideBankCards: e.target.checked })}
        />
      </label>
      <p className="text-xs text-slate-500">
        Thay đổi luật sẽ bỏ trạng thái sẵn sàng.
      </p>
    </section>
  );
}
