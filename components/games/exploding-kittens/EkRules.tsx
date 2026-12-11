import React from "react";

/** Tóm tắt luật hiển thị trong hộp "Luật chơi" (nguồn đầy đủ: public/games/expding-kitten/core_rule.md). */
export default function EkRules() {
  return (
    <ul className="list-disc space-y-2 pl-5">
      <li>
        Mỗi lượt, bạn đánh bao nhiêu lá tuỳ ý hoặc không đánh, rồi{" "}
        <b>rút 1 lá</b> để kết thúc lượt. Rút trúng <b>Mèo Nổ</b> mà không có{" "}
        <b>Defuse</b> là bị loại. Người cuối cùng còn sống thắng.
      </li>
      <li>
        <b>Defuse</b> cứu bạn khỏi Mèo Nổ. Sau đó bạn bí mật đặt Mèo Nổ lại vào
        chồng rút ở vị trí bất kỳ.
      </li>
      <li>
        <b>Attack</b> kết thúc lượt mà không rút. Người kế tiếp chơi 2 lượt, và
        số lượt cộng dồn nếu họ đánh Attack tiếp. <b>Skip</b> kết thúc lượt mà
        không rút.
      </li>
      <li>
        <b>Favor</b> bắt một người tự chọn 1 lá đưa cho bạn. <b>Shuffle</b> xáo
        chồng rút. <b>See the Future</b> cho bạn xem riêng 3 lá trên cùng.
      </li>
      <li>
        <b>Nope</b> huỷ một hành động, trừ Mèo Nổ và Defuse. Nope được cả lá
        Nope khác. Số lá Nope lẻ thì hành động bị huỷ.
      </li>
      <li>
        <b>Combo</b> chỉ có khi phòng bật. Đánh 2 lá giống nhau để cướp ngẫu
        nhiên 1 lá của một người. Đánh 3 lá giống nhau để gọi tên 1 lá muốn lấy.
      </li>
      <li>
        Hết giờ lượt thì game tự rút bài cho bạn. Hết giờ ở các hộp chọn thì
        game chọn ngẫu nhiên.
      </li>
    </ul>
  );
}
