# release-step: context của INLA-S

`CLAUDE.md` thắng file này: `terraform apply/destroy` và `deploy-*.bat` **do user chạy**, agent không tự chạy; migrate/seed chỉ chạy khi user yêu cầu. Agent chuẩn bị, đưa lệnh và kiểm tra.

## Môi trường
- Hiện các script deploy trỏ vào môi trường **dev** (`inla-s-dev-*`, AWS profile `inla-admin`). Production: nạp `inla-golive`, xem `INLA-S/document/golive/`.
- IT và SIT dùng chung dev (tài khoản test, cấu hình SLA).

## Trước khi deploy
- Kiểm tra theo bảng trong `CLAUDE.md` (frontend: `npm test`, `npm run lint`, `npm run build`; backend: `npm test` từng module; terraform: `fmt -check`, `validate`).
- Code phải đã push lên `origin/main`: script deploy tự đưa máy về `origin/main` mới nhất (`INLA-S/scripts/git-sync-main.bat`, `SKIP_GIT_SYNC=1` để deploy working tree).

## Thứ tự và lệnh (trong `INLA-S/`)
1. Hạ tầng: `terraform/iam` → `terraform/infra` → `terraform/api` (xem `terraform/README.md`).
2. Migrate DB khi có migration mới: trong `backend/db`, `npm run migrate` (cần `DATABASE_URL`).
3. Backend: `backend\deploy-api.bat` (đóng gói mọi module rồi `terraform apply -auto-approve`, **không có bước xem plan**: muốn xem trước thì tự chạy `terraform plan` trong `terraform/api`). Một module: `backend\<module>\deploy-*-api.bat`. File generator: `backend\file-generator\deploy-file-generator.bat`.
4. Frontend: `frontend\deploy-frontend.bat` (build, S3 sync, CloudFront invalidation).

`DATABASE_URL` do user tự đặt; không đưa vào chat, log hay file. Không đọc `*.tfstate`, `*.tfvars`, `.env`.

## Sau khi deploy
- URL dev: https://d2i3ye055vm13o.cloudfront.net
- IT: `gh workflow run it.yml`; SIT: `gh workflow run sit.yml` (không chạy SIT local). Tham số: skill `unit-test-inla`.

## Chưa có, cần user quyết
- Ai nghiệm thu và tiêu chí xong cho từng lần phát hành.
- Quy trình rollback chính thức (tạm thời: đưa code về commit cũ rồi deploy lại; không khôi phục cả DB).
