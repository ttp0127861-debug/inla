# INLA-S IT (integration test, chỉ gọi API)

Bộ IT kiểm các API của INLA-S trên môi trường **dev đã deploy**: API Gateway, Lambda, Cognito, Neon và S3 thật. IT **không mở trình duyệt**. Test đăng nhập Cognito bằng API rồi gọi thẳng API Gateway từ Node.

Bộ này tách từ SIT ngày 2026-12-09:
- Case chỉ gọi API nằm ở đây.
- Case có thao tác giao diện (mở trang, bấm, điền form, đọc DOM, chặn request của app) ở lại [`../sit`](../sit/README.md).
- Mã case giữ như khi còn ở SIT. Ví dụ RND-A16 vẫn là RND-A16, nên lịch sử và lệnh `--grep` không đổi.

## Phạm vi: validation ở IT chỉ theo ngoại lệ

IT kiểm bảo mật (role, quyền, phạm vi dữ liệu, token) và dữ liệu sau thao tác qua nhiều bước. Validation (giá trị, bắt buộc, độ dài, cặp cờ, tập dòng, loại tệp) là unit test ở `backend/<module>/test`. Mã case cũ nằm trong tên unit test:

| Mã case cũ ở IT | Unit test thay thế |
|---|---|
| SS-E (30 case thiếu/sai giá trị dòng, zero-lines, second-line, multi-invalid, baseline, moisture-lamination-blank, band-no-color, inner-partial, colors-range, pallet-both) | `backend/quotation/test/ss-e-submit-validation.test.js` |
| QA-C1…C31 | `backend/quotation/test/qa-save.test.js` («QA-C<n> …») |
| RND-C1…C49, RND-C-msg | `backend/quotation/test/rnd-save.test.js` («RND-C<n> …») |
| EXEC-C1, C1b, C2 | `backend/quotation/test/executor-save.test.js` («EXEC-C1 (n) …», «EXEC-C1b», «EXEC-C2») |
| EXEC-D1 | `backend/quotation/test/workflow-without-accounting.test.js` |
| RND-D4, RND-D7, RND-D10, RND-D11, RND-D12 | `attachment-confirm.test.js`, `qa-rnd-shared-task.test.js`, `rnd-complete-validation.test.js` (cùng thư mục) |
| H3, H5 (mã báo giá sai định dạng) | `backend/quotation/test/draft-save-parse.test.js` |
| H8 | `backend/s3/test/validation.test.js` |

Ngoại lệ validation cần DB thật, hoặc case UT làm không được/quá tốn kém/flaky (Claude tự chuyển theo `CLAUDE.md`, mục «Chiến lược test», và liệt kê từng case trong báo cáo để user rà soát), giữ ở IT (có comment «Ngoại lệ validation cần DB thật» trong test):
- SS-E flute-layer: trigger DB sóng–lớp phải ra 4xx chứ không 500.
- SS-E customer-inactive, contact-inactive, contact-other-create / put / move-blocked, no-primary: kiểm khách/liên hệ còn hoạt động, thuộc đúng khách, liên hệ chính, chặn chuyển liên hệ đang được nháp dùng.
- H3b: giá trị dài hơn rule (salesLineNote > 4000, itemName > 500) vẫn được DB lưu đủ.
- H4: tham chiếu khách/liên hệ sai (khách không tồn tại, không thuộc Sales, liên hệ của khách khác).
- RND-D8, RND-D9: câu SQL đếm tệp R&D sống theo từng dòng (tệp SKU này không tính cho SKU khác, tệp đã xóa không tính).

Role và quyền kiểm ở IT (không làm ở SIT; guard UI đã có unit test `routeAccess.test.ts`, `quotationListUi.test.tsx`). Bộ draft `tests/draft/g-roles.spec.ts` gồm G-api, G-own, G-s3, G-intact và G-list (danh sách `GET /quotations?workflowStatus=draft` của role khác không chứa nháp của Sales; thay phần «danh sách không có nháp» của SIT G-{role} UI). F2/F3 (DELETE nháp của role khác, kể cả ADMIN → 403) là G-api; C6b (PUT của ADMIN, QA → 403) cũng là G-api. SIT còn đúng một case role ở UI: SS-D2 (EXECUTOR).

Không truy vấn DB và không dùng credential AWS. Trạng thái đã lưu đọc qua API đọc. Object S3 kiểm bằng presign GET của app.

## Trước khi chạy

1. Dev đã deploy bản cần test: migrate và `backend/deploy-api.bat`. Bộ này không cần deploy frontend.
2. Tài khoản dùng chung với SIT:
   - `env/dev/.accounts` chỉ ghi `role=email`.
   - Mật khẩu dùng chung lấy từ biến `IT_USER_PWD`. Trên GitHub, giá trị này lấy từ secret `SIT_USER_PWD`.
3. Biến `IT_COGNITO_CLIENT_ID` là client id của Cognito app client `frontend`, lấy từ output terraform hoặc AWS Console → Cognito → `inla-s-dev-users` → App clients. App client này bật `USER_PASSWORD_AUTH` và không có client secret.
4. **Quota:** mỗi nháp tốn một số NNN trong giới hạn 999 mã/Sales/ngày. Báo giá đã gửi được ADMIN cancel khi dọn. Báo giá đã approved hoặc rejected thì giữ lại.

## Chạy trên máy

```bash
cd INLA-S/it
npm ci
export IT_USER_PWD='<mật khẩu dùng chung>'        # PowerShell: $env:IT_USER_PWD = '...'
export IT_COGNITO_CLIENT_ID='<client id>'
npx playwright test                       # cả sáu bộ
npx playwright test --project rnd         # một bộ: draft, sale-submit, qa, rnd, executor, sla
npx playwright test --grep "RND-A16"      # một số case
npx playwright test --grep @role          # ma trận quyền theo role
npx playwright show-report                # báo cáo HTML
```

Biến môi trường:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `IT_USER_PWD` | (bắt buộc) | Mật khẩu dùng chung của các tài khoản `test.*` |
| `IT_COGNITO_CLIENT_ID` | (bắt buộc) | Client id Cognito app client `frontend` |
| `IT_COGNITO_REGION` | `ap-southeast-1` | Region của user pool |
| `IT_API_URL` | URL API Gateway dev | API cần test |
| `IT_ATTACHMENTS_BUCKET` | `inla-s-dev-quotation-attachments` | Bucket đính kèm |
| `IT_ACCOUNTS_FILE` | `env/dev/.accounts` | File tài khoản |
| `IT_SLOW` | trống | `1` thì chạy cả case `@slow` |

Trước khi chạy case nào, global setup đăng nhập thử mọi role. Thiếu biến hoặc sai mật khẩu thì dừng ngay.

### Type API sinh từ openapi

`lib/api/` sinh từ `backend/{quotation,customer,configuration}/openapi.yaml` bằng `npm run gen:api`, không sửa tay. `npm run typecheck` sinh lại type rồi chạy `tsc`, nên assertion đọc field không có trong hợp đồng sẽ lỗi ngay ở bước này.

## Cấu trúc

| Thư mục / file | Nội dung |
|---|---|
| `lib/client.ts` | Đăng nhập Cognito (`InitiateAuth`), phiên theo role (`session(role)`, làm mới sau 40 phút), `apiCall` (tự gửi lại khi API Gateway trả 503/429), `apiNoAuth`, `freshSession`, `urlStatus`, `putToUrl` |
| `lib/test.ts` | `test`: fixture `tracked` / `created` tự dọn. Kèm `prepared`, `inPool`, `inParallel`, `useSitCustomer`, `cleanupAfterAll` |
| `lib/data.ts` | Khách SIT, nháp, gửi, đọc báo giá / dòng / task / lịch sử, `expectSubmitted`, `expectStillDraft`, presign GET |
| `lib/qa.ts`, `lib/rnd.ts`, `lib/executor.ts` | Payload và bước chuyển trạng thái của từng bước workflow |
| `tests/<bộ>/` | Case theo bộ: `draft`, `sale-submit`, `qa`, `rnd`, `executor`, `sla` |

Đọc task của báo giá chỉ có một cách là hộp việc `GET /tasks`, và hộp việc lọc theo role (spec delta 2026-12-08 task-inbox-by-role). Vì vậy task QA + R&D phải đọc bằng phiên QA (`qaRndInboxTasksOf`).

## Chạy trên GitHub Actions

Workflow **IT** (`.github/workflows/it.yml`):
- **Theo lịch:** mỗi tuần lúc 01:17 sáng thứ 6 giờ Việt Nam, cả sáu bộ, không bỏ `@gap`. SIT chạy lúc 02:17.
- **Chạy tay:** tick ô `suite_*` của các bộ cần chạy, kèm `grep` và `grep_invert` nếu cần.
- **Cần:** secret `SIT_USER_PWD` và biến Actions `IT_COGNITO_CLIENT_ID`. Nếu có, workflow dùng lại `SIT_API_URL` và `QUOTATION_ATTACHMENTS_BUCKET`.
- **Không chạy chồng:** SIT và IT dùng chung `concurrency` group `inla-s-dev-tests`, vì dùng chung tài khoản test và cấu hình SLA của dev.
- **Kết quả:** artifact `it-report`, giữ 7 ngày.

## Đã biết

- RND-A16 bắn khoảng 70 lệnh cùng lúc. Lambda dev có thể bị giới hạn đồng thời, khi đó API Gateway trả 503, hoặc s3 nhận `TooManyRequestsException` khi gọi quotation rồi trả 500. Ngày 2026-12-09 user đã chấp nhận lỗi này, chưa sửa.
