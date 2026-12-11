import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NamePicker } from "../../components/games/exploding-kittens/NamePicker";
import { NAMEABLE_TYPES } from "../../lib/games/exploding-kittens/cards";

function setup(value = "") {
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(<NamePicker value={value} onPick={onPick} onClose={onClose} />);
  const dialog = screen.getByRole("dialog", { name: "Gọi tên 1 lá" });
  return { onPick, onClose, dialog: within(dialog) };
}

describe("NamePicker", () => {
  it("shows every nameable card with its picture, without Exploding Kitten", () => {
    const { dialog } = setup();
    const cards = within(
      dialog.getByRole("list", { name: "Các lá có thể gọi tên" }),
    ).getAllByRole("button");
    expect(cards).toHaveLength(NAMEABLE_TYPES.length);
    expect(
      dialog.queryByRole("button", { name: "Exploding Kitten" }),
    ).toBeNull();
    for (const card of cards) {
      expect(card.style.backgroundImage).toMatch(/^url\(/);
    }
  });

  it("filters by search, ignoring accents and case", () => {
    const { dialog } = setup();
    const search = dialog.getByRole("searchbox", { name: "Tìm lá" });
    fireEvent.change(search, { target: { value: "CAT" } });
    expect(dialog.getByRole("button", { name: "Tacocat" })).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Nope" })).toBeNull();

    fireEvent.change(search, { target: { value: "khong co la nay" } });
    expect(dialog.getByText("Không có lá nào khớp")).toBeInTheDocument();
  });

  it("picks a card by click or by Enter on the first match", () => {
    const { dialog, onPick } = setup();
    fireEvent.click(dialog.getByRole("button", { name: "Skip" }));
    expect(onPick).toHaveBeenLastCalledWith("SKIP");

    const search = dialog.getByRole("searchbox", { name: "Tìm lá" });
    fireEvent.change(search, { target: { value: "defu" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onPick).toHaveBeenLastCalledWith("DEFUSE");
  });

  it("marks the current choice and closes via X, Escape or backdrop", () => {
    const { dialog, onClose } = setup("NOPE");
    expect(dialog.getByRole("button", { name: "Nope" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(dialog.getByRole("button", { name: "Đóng" }));
    fireEvent.keyDown(dialog.getByRole("searchbox"), { key: "Escape" });
    fireEvent.click(screen.getByTestId("ek-name-picker"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
