# Avatar người chơi

Thả ảnh avatar vào thư mục này. Người chơi chọn một trong các ảnh ở đây làm avatar trong phòng chờ.

- Định dạng: `.png`, `.webp`, `.jpg`/`.jpeg`, `.svg`, `.gif`, `.avif`.
- Ảnh vuông, nên từ 256×256 px trở lên, dung lượng nhỏ (dưới ~100 KB mỗi ảnh). Ảnh được cắt tròn khi hiển thị.
- Tên file chính là mã avatar (lưu vào database), nên đặt ngắn gọn, không dấu, ví dụ `meo-cam.png`, `robot-01.webp`.
  Đừng đổi tên hay xoá ảnh đã có người dùng: người đó sẽ quay về avatar chữ cái.
- Tên hiển thị (tiếng Việt) khai báo trong `names.json` cạnh ảnh, theo mã avatar: tên file bỏ đuôi, chữ thường,
  khoảng trắng thành `-` (ví dụ `polar bear.png` → `"polar-bear": "Gấu Bắc Cực"`). Thiếu tên thì hiện mã.
- Thứ tự trong bảng chọn theo tên file (sắp tự nhiên: `2` đứng trước `10`).

Danh sách ảnh được tạo tự động vào `fe/lib/avatars.generated.json` mỗi khi chạy `npm run dev`, `npm run build`
hoặc `npm test`. Chạy tay: `node scripts/generate-avatars.mjs` (trong `fe/`).
