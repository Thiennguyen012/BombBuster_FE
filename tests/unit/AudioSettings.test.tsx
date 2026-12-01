import React, { useEffect } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import AudioSettings from "../../components/table/AudioSettings";

it("opens and closes settings without unmounting the audio controls", () => {
  const unmount = vi.fn();
  function AudioControl() {
    useEffect(() => unmount, []);
    return <button type="button">Nhạc nền</button>;
  }
  render(
    <>
      <AudioSettings>
        <AudioControl />
      </AudioSettings>
      <button>Ngoài bảng</button>
    </>,
  );
  const trigger = screen.getByRole("button", { name: "Cài đặt âm thanh" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("button", { name: "Nhạc nền" })).toBeNull();
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Nhạc nền" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("button", { name: "Nhạc nền" })).toBeNull();
  expect(unmount).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Ngoài bảng" }));
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(unmount).not.toHaveBeenCalled();
});
