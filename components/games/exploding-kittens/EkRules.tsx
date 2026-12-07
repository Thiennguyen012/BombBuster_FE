import React from "react";

/** Tóm tắt luật hiển thị trong hộp "Luật chơi" (nguồn đầy đủ: public/games/expding-kitten/core_rule.md). */
export default function EkRules() {
  return (
    <ul className="list-disc space-y-2 pl-5">
      <li>
        Mỗi lượt: đánh bao nhiêu lá tuỳ ý (hoặc không), rồi <b>rút 1 lá</b> để
        kết thúc lượt. Rút trúng <b>Mèo nổ</b> mà không có <b>Gỡ mìn</b> là bị
        loại; người cuối cùng còn sống thắng.
      </li>
      <li>
        <b>Gỡ mìn</b>: cứu bạn khỏi Mèo nổ, rồi bí mật nhét Mèo nổ lại vào chồng
        rút ở vị trí bất kỳ.
      </li>
      <li>
        <b>Tấn công</b>: kết thúc lượt không rút; người kế tiếp chơi 2 lượt
        (cộng dồn nếu bị tấn công tiếp). <b>Bỏ lượt</b>: kết thúc lượt mà không
        rút.
      </li>
      <li>
        <b>Nhờ vả</b>: người bị chọn tự chọn 1 lá đưa bạn. <b>Xáo bài</b>: xáo
        chồng rút. <b>Xem tương lai</b>: xem riêng 3 lá trên cùng.
      </li>
      <li>
        <b>Không!</b>: huỷ một hành động (trừ Mèo nổ và Gỡ mìn). Có thể Không!
        lại một Không! — số lần lẻ là huỷ.
      </li>
      <li>
        <b>Combo</b> (nếu bật): 2 lá giống nhau → cướp ngẫu nhiên 1 lá của một
        người; 3 lá giống nhau → gọi tên 1 lá muốn lấy.
      </li>
      <li>
        Hết giờ lượt thì tự rút bài; các hộp chọn hết giờ sẽ chọn ngẫu nhiên.
      </li>
    </ul>
  );
}
