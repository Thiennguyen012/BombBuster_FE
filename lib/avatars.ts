import generated from "./avatars.generated.json";

/**
 * Một avatar có sẵn: `id` lưu ở backend, `file` là tên ảnh trong public/avatars,
 * `name` là tên hiển thị lấy từ public/avatars/names.json.
 */
export type AvatarOption = { id: string; file: string; name: string };

/** Danh sách sinh tự động từ fe/public/avatars (scripts/generate-avatars.mjs). */
export const AVATARS: AvatarOption[] = generated as AvatarOption[];

/** Tên hiển thị của avatar; null nếu chưa chọn hoặc không còn. */
export function avatarName(id?: string | null): string | null {
  if (!id) return null;
  return AVATARS.find((a) => a.id === id)?.name ?? null;
}

/** Đường dẫn ảnh của avatar; null nếu chưa chọn hoặc ảnh không còn trong thư mục. */
export function avatarUrl(id?: string | null): string | null {
  if (!id) return null;
  const option = AVATARS.find((a) => a.id === id);
  return option ? `/avatars/${encodeURIComponent(option.file)}` : null;
}
