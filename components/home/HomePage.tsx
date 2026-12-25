"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGameStore } from "../../store/gameStore";
import {
  CATALOG,
  CATEGORY_FILTERS,
  gameTags,
  matchesSearch,
  pathOfGame,
  type GameCategory,
  type GameInfo,
} from "../../lib/games/catalog";
import RecoveryLoading from "../RecoveryLoading";
import { savedGameType } from "../../lib/savedSessions";
import EkRules from "../games/exploding-kittens/EkRules";
import CatanRules from "../games/catan/CatanRules";
import SeRules from "../games/side-effect/SeRules";
import "./home.css";

const CODE_LENGTH = 6;

/** Tóm tắt luật Bomb Busters (nguồn: docs/core_rule.md, mục 1 Tổng quan). */
function BombBusterRules() {
  return (
    <ul className="home-rules">
      <li>
        Cả đội hợp tác gỡ một quả bom. Mỗi người có một dãy dây xếp tăng dần,
        chỉ mình bạn thấy số trên dây của mình.
      </li>
      <li>
        Đến lượt, bạn chỉ vào một dây của đồng đội và đoán số của nó. Bạn phải
        đang cầm một dây cùng số đó.
      </li>
      <li>
        Đoán đúng thì cắt cả hai dây. Đoán sai thì đồng hồ kích nổ tiến một bước
        và số thật của dây đó bị lộ cho cả bàn.
      </li>
      <li>
        Cắt trúng dây đỏ hoặc đồng hồ kích nổ chạm ô đầu lâu là bom nổ. Cắt hết
        mọi dây là cả đội thắng.
      </li>
    </ul>
  );
}

const RULES: Record<string, () => React.ReactElement> = {
  bombbusters: BombBusterRules,
  "exploding-kittens": () => (
    <div className="home-rules">
      <EkRules />
    </div>
  ),
  catan: () => (
    <div className="home-rules">
      <CatanRules />
    </div>
  ),
  "side-effect": () => (
    <div className="home-rules">
      <SeRules />
    </div>
  ),
};

/** Ảnh bìa vẽ bằng CSS cho từng game. */
function Banner({ game }: { game: GameInfo }) {
  return (
    <div className={`home-banner home-banner-${game.path}`} aria-hidden="true">
      {game.path === "catan" ? (
        <div className="home-banner-island">
          <span className="is-hills" />
          <span className="is-forest" />
          <span className="is-fields" />
          <span className="is-house" />
        </div>
      ) : game.path === "phong-kham-loan" ? (
        <div className="home-banner-pills">
          <span className="is-card">Rx</span>
          <span className="is-pill" />
          <span className="is-pill is-b" />
        </div>
      ) : game.path === "bomb-buster" ? (
        <div className="home-banner-wires">
          <span className="is-blue" />
          <span className="is-red" />
          <span className="is-yellow" />
          <span className="is-equip" />
        </div>
      ) : (
        <div className="home-banner-cards">
          <span className="is-back" />
          <span className="is-front">
            <svg viewBox="0 0 24 24">
              <circle cx="11" cy="14" r="6" />
              <path d="M15.5 9.5 18 7M18 7l1.5-1.5M18 7l1.5 1.5" />
            </svg>
          </span>
        </div>
      )}
      <strong>{game.banner}</strong>
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const {
    screen,
    gameType,
    recoveryStatus,
    restoreSession,
    nickname,
    setNickname,
    joinRoom,
    isLoading,
    error,
    clearError,
  } = useGameStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<GameCategory | "all">("all");
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [rulesFor, setRulesFor] = useState<GameInfo | null>(null);

  // Đang có phòng dở (phiên lưu trên trình duyệt): khôi phục rồi đưa về trang của game đó.
  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);
  useEffect(() => {
    if (screen !== "lobby") router.replace(pathOfGame(gameType));
  }, [screen, gameType, router]);

  const games = useMemo(
    () =>
      CATALOG.filter(
        (game) =>
          (category === "all" || game.categories.includes(category)) &&
          matchesSearch(game, query),
      ),
    [category, query],
  );

  if (
    recoveryStatus === "checking" ||
    recoveryStatus === "connecting" ||
    screen !== "lobby"
  ) {
    return (
      <RecoveryLoading
        connecting={recoveryStatus === "connecting"}
        game={screen !== "lobby" ? gameType : savedGameType()}
      />
    );
  }

  const validCode = code.length === CODE_LENGTH;
  const validName = nickname.trim().length > 0;
  const joinError =
    error === "ROOM_NOT_FOUND" || error === "Không tìm thấy phòng"
      ? "Không tìm thấy phòng với mã này."
      : error;
  const Rules = rulesFor ? RULES[rulesFor.slug] : null;

  const submitJoin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validName || !validCode || isLoading) return;
    try {
      // Vào được phòng thì store chuyển sang màn "room": effect ở trên đưa sang trang game.
      await joinRoom(code, nickname.trim());
    } catch {
      /* Store đã ghi lỗi; hộp thoại hiện lỗi đó. */
    }
  };

  return (
    <div className="home-page">
      <header className="home-header">
        <Link href="/" className="home-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" width={28} height={28} />
          <span>tBoardgameRoom</span>
        </Link>
        <form
          className="home-join"
          onSubmit={(event) => {
            event.preventDefault();
            if (!validCode) return;
            clearError();
            setJoining(true);
          }}
        >
          <label htmlFor="home-code">Có mã phòng?</label>
          <input
            id="home-code"
            value={code}
            onChange={(event) =>
              setCode(
                event.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, "")
                  .slice(0, CODE_LENGTH),
              )
            }
            placeholder="VD: TCJ1BA"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={CODE_LENGTH}
          />
          <button type="submit" disabled={!validCode}>
            Vào phòng
          </button>
        </form>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <h1>Chọn game, tạo phòng, rủ hội vào chơi.</h1>
          <p>
            Board game online cho nhóm bạn: không cần cài đặt, chỉ cần gửi mã
            phòng.
          </p>
        </section>

        <div className="home-tools">
          <label className="home-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="home-sr-only">Tìm game</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm game... (vd: mèo nổ, bomb)"
            />
          </label>
          <div
            className="home-filters"
            role="radiogroup"
            aria-label="Lọc theo loại game"
          >
            {CATEGORY_FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                role="radio"
                aria-checked={category === filter.id}
                className={category === filter.id ? "is-active" : undefined}
                onClick={() => setCategory(filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <div className="home-section-head">
          <h2>Game sẵn có</h2>
          <span>{games.length} game sẵn có</span>
        </div>

        <div className="home-grid">
          {games.map((game) => (
            <article
              key={game.slug}
              className="home-card"
              data-testid={`home-game-${game.path}`}
            >
              <Link href={`/${game.path}`} tabIndex={-1} aria-hidden="true">
                <Banner game={game} />
              </Link>
              <div className="home-card-body">
                <h3>
                  <Link href={`/${game.path}`}>{game.name}</Link>
                  {game.isNew && <span className="home-new">Mới</span>}
                </h3>
                <p>{game.description}</p>
                <ul className="home-tags">
                  {gameTags(game).map((tag) => (
                    <li key={tag}>{tag}</li>
                  ))}
                </ul>
                <div className="home-card-actions">
                  <button
                    type="button"
                    className="home-ghost"
                    onClick={() => setRulesFor(game)}
                  >
                    Luật chơi
                  </button>
                  <Link href={`/${game.path}`} className="home-primary">
                    Tạo phòng
                  </Link>
                </div>
              </div>
            </article>
          ))}
          {games.length === 0 && (
            <div className="home-empty">
              Không tìm thấy game nào khớp với tìm kiếm.
            </div>
          )}
          <div className="home-soon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9" />
            </svg>
            <strong>Game mới đang được làm</strong>
            <span>Sắp có thêm game cho nhóm bạn.</span>
          </div>
        </div>
      </main>

      {joining && (
        <div
          className="home-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-join-title"
        >
          <form className="home-modal-panel" onSubmit={submitJoin}>
            <h2 id="home-join-title">Vào phòng {code}</h2>
            <label className="home-field">
              <span>Tên của bạn</span>
              <input
                value={nickname}
                onChange={(event) => {
                  setNickname(event.target.value);
                  clearError();
                }}
                placeholder="Nhập tên hiển thị"
                autoComplete="nickname"
                maxLength={20}
                autoFocus
              />
            </label>
            {joinError && (
              <p className="home-error" role="alert">
                {joinError}
              </p>
            )}
            <div className="home-modal-actions">
              <button
                type="button"
                className="home-ghost"
                onClick={() => {
                  setJoining(false);
                  clearError();
                }}
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="home-primary"
                disabled={!validName || isLoading}
              >
                {isLoading ? "Đang vào..." : "Vào phòng"}
              </button>
            </div>
          </form>
        </div>
      )}

      {rulesFor && Rules && (
        <div
          className="home-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-rules-title"
          onClick={() => setRulesFor(null)}
        >
          <div
            className="home-modal-panel home-modal-wide"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="home-rules-title">Luật chơi {rulesFor.name}</h2>
            <div className="home-rules-body">
              <Rules />
            </div>
            <div className="home-modal-actions">
              <button
                type="button"
                className="home-ghost"
                onClick={() => setRulesFor(null)}
              >
                Đóng
              </button>
              <Link href={`/${rulesFor.path}`} className="home-primary">
                Tạo phòng
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
