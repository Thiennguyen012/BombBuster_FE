import React from "react";

/** Tóm tắt luật cho hộp "Luật chơi" (nguồn đầy đủ: docs/games/catan/catan_core_rule.md). */
export default function CatanRules() {
  return (
    <ul className="list-disc space-y-2 pl-5">
      <li>
        Mỗi người xây làng, thành phố và đường trên một hòn đảo lục giác. Ai đạt{" "}
        <b>10 điểm</b> trong lượt của mình trước thì thắng.
      </li>
      <li>
        Đầu ván, mỗi người đặt 2 làng và 2 đường theo thứ tự xuôi rồi ngược.
        Làng thứ hai cho ngay 1 lá tài nguyên của mỗi ô kề nó.
      </li>
      <li>
        Mỗi lượt bắt đầu bằng <b>tung 2 xúc xắc</b>. Ô có số trùng tổng điểm sản
        xuất: làng kề ô nhận 1 lá, thành phố nhận 2 lá. Ô có Kẻ cướp không sản
        xuất.
      </li>
      <li>
        Tung ra <b>7</b>: ai có nhiều hơn 7 lá phải bỏ một nửa (làm tròn xuống).
        Người tung dời Kẻ cướp sang ô khác và lấy ngẫu nhiên 1 lá của một người
        có nhà kề ô đó.
      </li>
      <li>
        Sau khi tung, bạn được giao dịch và xây theo thứ tự tuỳ ý. Đường: Gạch +
        Gỗ. Làng: Gạch + Gỗ + Len + Lúa. Thành phố: 3 Quặng + 2 Lúa (nâng cấp từ
        làng). Lá phát triển: Quặng + Len + Lúa.
      </li>
      <li>
        Làng phải cách mọi công trình khác ít nhất 2 cạnh và nối với đường của
        bạn. Đường không được đi xuyên qua công trình của người khác.
      </li>
      <li>
        Đổi với ngân hàng theo tỉ lệ 4:1, hoặc 3:1 / 2:1 nếu bạn có nhà ở cảng.
        Với người chơi khác, bạn tự thương lượng; không được cho không.
      </li>
      <li>
        Mỗi lượt chơi tối đa 1 lá phát triển và không chơi lá vừa mua trong
        lượt. Hiệp sĩ dời Kẻ cướp; lá Điểm thắng giữ bí mật và tự cộng điểm.
      </li>
      <li>
        <b>Đường dài nhất</b> (từ 5 đoạn) và <b>Đạo quân mạnh nhất</b> (từ 3
        Hiệp sĩ) mỗi thẻ được 2 điểm. Người khác phải vượt hẳn mới lấy được.
      </li>
      <li>
        Hết giờ thì game tự xử lý: tự tung xúc xắc, tự kết thúc lượt, chọn ngẫu
        nhiên lá cần bỏ hoặc vị trí cho Kẻ cướp.
      </li>
    </ul>
  );
}
