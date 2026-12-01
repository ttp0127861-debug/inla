---
name: Daily Code Review Improvement
about: Đề xuất cải thiện tự động từ Claude Code Review
---

## Tóm tắt (Summary)
<!-- 1–2 câu ngắn gọn: Vấn đề là gì và tại sao cần sửa/cải thiện ngay -->

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Phân loại (Category)** | `Bug` / `Performance` / `Security` / `UX/UI` / `Refactor` / `Tech Debt` |
| **Độ ưu tiên (Priority)** | `P0 - Khẩn cấp` / `P1 - Cao` / `P2 - Trung bình` / `P3 - Thấp` |
| **Tác động (Impact)** | `Cao` / `Trung bình` / `Thấp` |
| **Ước lượng (Effort)** | `S (< 1h)` / `M (1–4h)` / `L (> 4h)` |

---

## Hiện trạng & Bằng chứng (Current State)
<!-- Mô tả hành vi/cấu trúc hiện tại và chỉ rõ vị trí trong codebase -->
- **File liên quan:** `path/to/file.tsx` (dòng `X` – `Y`)
- **Nguyên nhân gốc (Root Cause):** [Giải thích ngắn gọn tại sao code hiện tại gây lỗi, chậm, hoặc khó bảo trì]

```ts
// Trích đoạn code hiện tại có vấn đề (tối đa 10–15 dòng)
```

---

## Đề xuất giải pháp (Proposed Solution)
<!-- Mô tả cụ thể hướng xử lý và đoạn code mẫu sau khi tối ưu -->

```ts
// Đoạn code đề xuất sau khi cải thiện
```

---

## Tiêu chí nghiệm thu (Acceptance Criteria)
<!-- Checklist cụ thể để xác nhận task đã hoàn thành -->
- [ ] [Tiêu chí kỹ thuật 1]
- [ ] [Tiêu chí kỹ thuật 2]
- [ ] Không làm hỏng các tính năng / test hiện có

---

## Cách kiểm thử & Rủi ro (Verification & Risks)
- **Cách test:** [Bước kiểm tra trên trình duyệt, API, hoặc lệnh test cần chạy]
- **Rủi ro / Ảnh hưởng phụ:** [Các màn hình hoặc module khác có thể bị ảnh hưởng, hoặc ghi "Không có"]
