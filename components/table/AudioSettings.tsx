"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export default function AudioSettings({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !container.current?.contains(event.target)
      )
        setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="audio-settings" ref={container}>
      <button
        ref={trigger}
        type="button"
        className="audio-settings-trigger"
        aria-label="Cài đặt"
        aria-expanded={open}
        aria-controls="audio-settings-panel"
        onClick={() => setOpen((value) => !value)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2h2l.5 2.2a8 8 0 0 1 1.7.7l1.9-1.2 1.4 1.4-1.2 1.9a8 8 0 0 1 .7 1.7L21 9.2v2l-2.2.5a8 8 0 0 1-.7 1.7l1.2 1.9-1.4 1.4-1.9-1.2a8 8 0 0 1-1.7.7L13.8 20h-2l-.5-2.2a8 8 0 0 1-1.7-.7l-1.9 1.2-1.4-1.4 1.2-1.9a8 8 0 0 1-.7-1.7L4.6 12.8v-2l2.2-.5a8 8 0 0 1 .7-1.7L6.3 6.7l1.4-1.4 1.9 1.2a8 8 0 0 1 1.7-.7z" />
          <circle cx="12.8" cy="11.6" r="3" />
        </svg>
      </button>
      <div
        id="audio-settings-panel"
        className="audio-settings-panel"
        hidden={!open}
      >
        <strong>Cài đặt</strong>
        <span className="audio-settings-section-label">Âm thanh</span>
        {children}
      </div>
    </div>
  );
}
