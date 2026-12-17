import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("../../lib/avatars", () => {
  const AVATARS = [{ id: "panda", file: "panda.png", name: "Gấu trúc" }];
  const find = (id?: string | null) => AVATARS.find((a) => a.id === id);
  return {
    AVATARS,
    avatarName: (id?: string | null) => find(id)?.name ?? null,
    avatarUrl: (id?: string | null) =>
      find(id) ? `/avatars/${find(id)!.file}` : null,
  };
});

import PlayerFace from "../../components/PlayerFace";
import { useGameStore } from "../../store/gameStore";

describe("PlayerFace", () => {
  beforeEach(() => {
    useGameStore.setState({
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "1",
        players: [
          { id: "1", nickname: "An", avatar: "panda" },
          { id: "2", nickname: "Bình", avatar: null },
          { id: "3", nickname: "Chi", avatar: "da-xoa" },
        ],
        gameId: 5,
      },
    });
  });

  it("shows the avatar picked in the waiting room", () => {
    const { container } = render(<PlayerFace playerId="1" name="An" />);
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "/avatars/panda.png");
    expect(img).toHaveAttribute("title", "Gấu trúc");
  });

  it("falls back to the initial when there is no (or no longer an) avatar", () => {
    expect(
      render(<PlayerFace playerId="2" name="bình" />).container,
    ).toHaveTextContent("B");
    expect(
      render(<PlayerFace playerId="3" name="Chi" />).container.querySelector(
        "img",
      ),
    ).toBeNull();
    expect(
      render(<PlayerFace playerId="9" name="Lạ" />).container,
    ).toHaveTextContent("L");
  });

  it("updates when the player changes avatar", () => {
    const { container, rerender } = render(
      <PlayerFace playerId="2" name="Bình" />,
    );
    expect(container.querySelector("img")).toBeNull();
    const room = useGameStore.getState().room!;
    useGameStore.setState({
      room: {
        ...room,
        players: room.players.map((p) =>
          p.id === "2" ? { ...p, avatar: "panda" } : p,
        ),
      },
    });
    rerender(<PlayerFace playerId="2" name="Bình" />);
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "/avatars/panda.png",
    );
  });
});
