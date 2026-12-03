## Issue phụ thuộc issue khác

Khi issue chưa làm được vì phụ thuộc code hoặc test **chưa tồn tại**, và một issue trong mục «Issue đang mở» bên dưới sẽ tạo ra phần đó, thì:

- Hoàn tác mọi thay đổi đã làm.
- Tạo đúng một file `.ai-blocked.json` ở gốc repo: `{"dependsOn": [số issue], "reason": "phụ thuộc gì, vì sao"}` (`reason` bằng tiếng Việt).
- Không sửa file nào khác.

Workflow sẽ nâng priority của các issue đó lên một bậc để chúng được làm trước. Không có issue nào tạo ra phần còn thiếu thì làm theo mục dưới.

## Issue cần làm thủ công

Khi issue không thể làm tự động — cần sửa vùng cấm ở trên, cần quyết định của người, thiếu thông tin, hoặc vượt quá một thay đổi nhỏ an toàn — thì:

- Hoàn tác mọi thay đổi đã làm.
- Tạo đúng một file `.ai-manual.md` ở gốc repo, ghi ngắn gọn bằng tiếng Việt: vì sao cần làm thủ công và người làm cần sửa những gì.
- Không sửa file nào khác.
