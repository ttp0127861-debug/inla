export type Bm02BoxCategoryOption = {
  /** Giá trị lưu BM02 / API */
  value: string;
  description: string;
};

/** Loại thùng carton — value === nhãn hiển thị */
export const BM02_BOX_CATEGORY_OPTIONS: readonly Bm02BoxCategoryOption[] = [
  {
    value: "RSC – thùng đối khẩu",
    description:
      "Thùng thường, nắp trên và nắp đáy gập vào giữa; thường dán keo hoặc bấm ghim cạnh hông.",
  },
  {
    value: "Thùng nắp chồm",
    description: "Nắp trên hoặc nắp đáy dài hơn để chồm lên nhau, tăng phần che phủ và độ kín.",
  },
  {
    value: "Thùng nắp gài",
    description:
      "Hộp có tai gài để đóng mở, thường không cần dán keo khi sử dụng; phù hợp đóng hàng bán lẻ hoặc thương mại điện tử.",
  },
  {
    value: "Hộp nắp gài bế liền",
    description:
      "Hộp tạo hình bằng khuôn bế, nắp và thân liền một phôi; có thể có tai khóa, tai chống bung hoặc đáy khóa.",
  },
  {
    value: "Hộp âm dương / nắp rời",
    description:
      "Gồm hai phần riêng: thân hộp và nắp chụp bên ngoài. Ghi rõ nắp chụp toàn phần hay chụp một phần.",
  },
  {
    value: "Khay carton",
    description: "Dạng khay hở phía trên, thường dùng đựng, trưng bày hoặc gom sản phẩm.",
  },
  {
    value: "Khay có nắp / hộp kiểu khay",
    description: "Gồm phần khay và nắp liền hoặc nắp rời; cần ghi rõ kiểu nắp và cách khóa.",
  },
  {
    value: "Thùng có vách ngăn",
    description:
      "Có thêm vách hoặc ô chia bên trong để cố định, tách các sản phẩm; báo giá nên ghi số ngăn và kích thước từng ô nếu có.",
  },
  {
    value: "Tấm phôi/Tấm lót",
    description:
      "Một phôi carton gập quanh sản phẩm; thường dùng cho hàng phẳng hoặc cần bao bọc sát. Hoặc tấm phôi carton bình thường",
  },
  {
    value: "Khác",
    description:
      "Dùng khi mẫu có hình dáng, nắp khóa hoặc cách lắp ráp riêng; nên đính kèm bản vẽ hoặc mẫu duyệt.",
  },
] as const;

const descriptionByValue = new Map(BM02_BOX_CATEGORY_OPTIONS.map((opt) => [opt.value, opt.description]));

export function boxCategoryDescriptionFor(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return descriptionByValue.get(trimmed);
}