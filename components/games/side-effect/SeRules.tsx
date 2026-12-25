import React from "react";

/** Tóm tắt luật hiển thị trong hộp "Luật chơi" (nguồn đầy đủ: docs/games/side-effect). */
export default function SeRules() {
  return (
    <ul className="list-disc space-y-2 pl-5">
      <li>
        Mỗi người bắt đầu với 4 <b>Bệnh Lý</b> ngửa (3 nếu từ 6 người). Ai{" "}
        <b>chữa khỏi tất cả</b> trước thì thắng: mọi Bệnh Lý đều có Thuốc đè
        lên, hoặc không còn Bệnh Lý nào.
      </li>
      <li>
        Mỗi lượt: <b>rút 2 lá</b>, <b>đánh tối đa 2 lá</b> (có thể không đánh),
        rồi kết thúc lượt. Cuối lượt chỉ giữ tối đa 6 lá.
      </li>
      <li>
        <b>Thuốc</b> đặt lên đúng Bệnh Lý của bạn. Nhưng mỗi Thuốc có tác dụng
        phụ: bạn <b>dễ nhiễm</b> các bệnh trong mục “Có thể gây ra”, người khác
        được nhét những bệnh đó cho bạn (không trùng bệnh đang có).
      </li>
      <li>
        <b>Liệu Pháp</b> loại hẳn 1 Bệnh Lý của bạn (trừ Chứng Run); bệnh đó có
        thể bị nhiễm lại. Chán Ăn không có Thuốc, chỉ Liệu Pháp chữa được.
      </li>
      <li>
        <b>Triệu Chứng</b> đánh vào Bệnh Lý chưa điều trị của người khác: họ
        phải chịu hình phạt ghi trên bệnh đó.
      </li>
      <li>
        <b>Chẩn Đoán Sai</b> đổi 1 Bệnh Lý chưa điều trị của bạn lấy 1 Bệnh Lý
        trên tay. <b>Kháng Thuốc</b> loại 1 lá Thuốc bạn chọn của người khác.
      </li>
      <li>
        Không đổi hay tặng bài cho nhau. Mỗi người chỉ có 1 Bệnh Lý mỗi loại, và
        Thuốc chỉ chữa được cho chính mình.
      </li>
    </ul>
  );
}
