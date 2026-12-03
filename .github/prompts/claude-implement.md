## Quyền riêng của Claude Code: terraform

Mục «Cấm sửa» ở trên có ngoại lệ: **được sửa** code terraform trong `INLA-S/terraform/` và `terraform/` (gốc repo).

- Vẫn cấm: `*.tfstate*`, `*.tfvars`, thư mục `.terraform/`, và mọi vùng cấm khác ở trên.
- Sửa `INLA-S/terraform/` thì theo rule terraform chèn bên dưới (nếu có). `terraform/` ở gốc quản lý chính repo GitHub: chỉ sửa khi issue yêu cầu rõ.
- Không chạy `terraform plan`, `apply`, `destroy`, `import` hay lệnh `state`; không có credential cloud. Được chạy `terraform fmt` và `terraform init -backend=false` + `terraform validate`.
- Không đổi `.terraform.lock.hcl` hay phiên bản provider, trừ khi issue yêu cầu.
- Rule terraform đòi trình plan và chờ duyệt trước khi sửa `.tf`: ở lần chạy này, PR mở ra chính là bản để người duyệt, nên cứ sửa. Phần chờ duyệt trước `apply` vẫn giữ nguyên — không chạy `apply`.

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
