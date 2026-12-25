"use client";

import { createContext, useContext } from "react";
import {
  QUALITY_TIERS,
  type Quality,
  type QualityTier,
} from "../../../../../lib/games/catan/3d/settings";

export type SceneQuality = {
  level: Quality;
  tier: QualityTier;
  /** Chuyển động môi trường bật (đã tính cả prefers-reduced-motion). */
  ambient: boolean;
  /** prefers-reduced-motion: tắt hoạt ảnh không cần thiết. */
  reduced: boolean;
};

export const QualityContext = createContext<SceneQuality>({
  level: "medium",
  tier: QUALITY_TIERS.medium,
  ambient: true,
  reduced: false,
});

export const useQuality = () => useContext(QualityContext);
