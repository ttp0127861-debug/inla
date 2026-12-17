# INLA-S SIT (Playwright)

> **SIT luôn chạy trên dev, không chạy local.** Chạy bằng workflow **SIT** (`.github/workflows/sit.yml`, mục «Chạy trên GitHub Actions» bên dưới): mật khẩu tài khoản test nằm ở secret `SIT_USER_PWD` của GitHub, không có trên máy cá nhân.

> **Tách SIT / IT (2026-12-09):** từ ngày này SIT chỉ gồm case có thao tác giao diện: mở trang, bấm, điền form, đọc DOM, chặn request của app.
> - Case chỉ gọi API đã chuyển sang [`../it`](../it/README.md) (workflow `it.yml`), giữ nguyên mã case.
> - Các mục dưới đây vẫn liệt kê đủ case của từng bộ, kể cả case đã sang IT. Muốn biết case đang nằm bên nào thì tìm mã case trong `sit/tests` hoặc `it/tests`.
> - Bộ draft: nhóm H (API bất thường) và G-api, G-own, G-s3, G-intact, G-list đã sang IT.
> - Bộ qa, rnd, executor: gần hết phần API đã sang IT. Ở lại SIT có QA-D3 và QA-D9 (chỉ role rnd), RND-E3, RND-E10, RND-E11 và EXEC-E3 (đã gộp EXEC-F4).
> - Bộ sla: chỉ SLA-A5 ở lại SIT.
>
> **Tinh gọn theo chiến lược test (2026-12-09, `CLAUDE.md` mục «Chiến lược test»):** validation làm ở unit test (ngoại lệ: case UT không làm được/quá tốn kém/flaky, Claude tự chuyển và liệt kê trong báo cáo để user rà soát); role/quyền ở IT; SIT chỉ giữ UI/UX mà unit test không kiểm được và main flow. Case UI đã chuyển unit test (`frontend/**/*.test.ts(x)`) hoặc xóa vì đã có tương đương; các mục dưới ghi rõ case nào ở đâu, mã case giữ trong tên unit test. Case role ở UI chỉ còn SS-D2 (EXECUTOR) và QA-D9 (rnd).

Kiểm thử tích hợp hệ thống (SIT) cho hai tính năng: **Lưu nháp** (project `draft`, thư mục `tests/`) và **sale-submit** (project `sale-submit`, thư mục `tests/sale-submit/`, xem mục cuối). Test chạy trên môi trường **dev đã deploy**: CloudFront, API Gateway, Cognito, Neon và S3 thật. Package này tách riêng, không thuộc test của `frontend/`, và chỉ chạy tay.

Test chỉ kiểm qua **UI và network** (request tới API Gateway và S3). Không truy vấn DB, không dùng credential AWS. Phần kiểm DB của T19 (mục D) thay bằng API đọc: `GET /quotations/{code}` (dòng, cột khách hàng) và `GET …/line-items/{n}/sales` (sales còn hay không, file chưa xóa mềm); trạng thái object S3 kiểm bằng presign get của app.

## Trước khi chạy

1. Dev đã deploy bản cần test: migrate, `backend/deploy-api.bat`, `frontend/deploy-frontend.bat`.
2. Tài khoản: `env/dev/.accounts` (đã commit) chỉ ghi `role=email`, mỗi nhóm Cognito một tài khoản `test.*@inla.vn`: `sales`, `admin`, `director`, `executor`, `qa`, `rnd`, `accounting`. **Mật khẩu dùng chung** lấy từ biến `SIT_USER_PWD`, không ghi vào file (file có mật khẩu bị từ chối).
   - `sales` (`test.sales@inla.vn`) là chủ các nháp SIT tạo ra. Cần ít nhất một khách hàng đang hoạt động, có người liên hệ chính và quan hệ Sales với tài khoản này, **và** ít nhất một khách có từ 2 người liên hệ đang hoạt động (A6). Trên dev hiện có 2 khách đạt điều kiện này.
   - Các role còn lại kiểm không tạo, sửa, xóa, xem được nháp (nhóm F, G).
   - Chưa có Sales thứ hai nên **chưa kiểm được «Sales khác không thấy nháp» (404 theo chủ sở hữu)**. Tạo thêm `test.sales2@inla.vn` (nhóm SALES) nếu cần phủ case này.
3. **Quota:** mỗi nháp tốn một số NNN trong giới hạn 999 mã/Sales/ngày. Xóa nháp không trả lại số. Một lần chạy bộ draft tạo khoảng 3 nháp (A2, b-edit, F1).

## Chạy trên máy

```bash
cd INLA-S/sit
npm ci
npx playwright install chromium
export SIT_USER_PWD='<mật khẩu dùng chung>'   # PowerShell: $env:SIT_USER_PWD = '...'
npx playwright test                 # tất cả các bộ (draft, sale-submit, qa, rnd, executor, sla, ux)
npx playwright test --project draft        # chỉ Lưu nháp
npx playwright test --project sale-submit  # chỉ sale-submit
npx playwright test --project qa           # chỉ QA lưu tiêu chuẩn kỹ thuật
npx playwright test --project rnd          # chỉ R&D (dữ liệu theo SKU, tệp R&D, Hoàn thành)
npx playwright test --project executor     # chỉ EXECUTOR (đơn giá theo SKU, từ chối SKU, Hoàn thành)
npx playwright test --project sla          # chỉ cấu hình SLA của Admin (đổi rồi khôi phục cấu hình SLA của dev)
npx playwright test --grep "A2|F1"  # một số case
npx playwright test --grep @role    # ma trận quyền theo role
npx playwright test --grep-invert @gap  # bỏ case đang chờ sửa lệch rule/đặc tả
npx playwright show-report          # xem báo cáo HTML
npm run ux                          # chụp màn hình cho Claude UX Scan, ra ux-shots/
```

`npm test` chạy sáu bộ SIT (draft, sale-submit, qa, rnd, executor, sla). `npx playwright test` không kèm `--project` chạy cả project `ux` (chụp màn hình, xem mục dưới).

Biến môi trường (đều tùy chọn):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SIT_BASE_URL` | `https://d2i3ye055vm13o.cloudfront.net` | URL frontend |
| `SIT_API_URL` | URL API Gateway dev (như `frontend/src/api/http.ts`) | Dùng cho các lệnh gọi API trực tiếp (kiểm 403/404, presign get) |
| `SIT_ATTACHMENTS_BUCKET` | `inla-s-dev-quotation-attachments` | Bucket đính kèm |
| `SIT_CUSTOMER_QUERY` | trống = khách đầu tiên | Từ khóa tìm khách hàng cho nháp test |
| `SIT_ACCOUNTS_FILE` | `env/dev/.accounts` | File tài khoản |

### Type API sinh từ openapi

Type response API trong `lib/api/` được sinh từ `backend/quotation/openapi.yaml`, `backend/customer/openapi.yaml` và `backend/configuration/openapi.yaml` (`npm run gen:api`). Không sửa tay các file này. `npm run typecheck` sinh lại type rồi chạy `tsc`, nên assertion đọc field không có trong hợp đồng sẽ lỗi ngay khi typecheck, không đợi tới lúc chạy SIT. Nếu openapi đổi, `git diff lib/api/` sau typecheck cho thấy hợp đồng đã đổi ở đâu.

Sửa helper dùng chung thì chạy thử 1–2 case đại diện trước (ví dụ `--grep "SS-C1"`), rồi mới chạy cả project.

## Chụp màn hình cho UX scan (project `ux`)

Project `ux` (`tests/ux/capture.spec.ts`) không kiểm đúng sai mà chụp các màn hình theo role cho workflow **Claude UX Scan** (`.github/workflows/claude-ux-scan.yml`): khách (đăng nhập, lỗi đăng nhập, quên mật khẩu, phiên hết hạn) và 7 role `sales`, `admin`, `director`, `executor`, `qa`, `rnd`, `accounting` (dashboard, danh sách và một báo giá role đó thấy, tab theo role, task, báo cáo, khách hàng, quản trị, màn không có quyền). Desktop 1440×900 chụp mọi màn; mobile 390×844 chỉ các màn chính. Danh sách màn theo role ở `PLAN` trong spec, theo `frontend/src/auth/routeAccess.ts`.

- Chỉ mở trang và form, **không lưu, không gửi**: không tạo nháp, không tốn quota mã báo giá. Không assert nội dung: màn lỗi thì ảnh lỗi là bằng chứng.
- Kết quả: `ux-shots/` (PNG + `manifest.json`: role, viewport, route, file code của màn, nội dung hộp `alert`/`confirm` gốc). Thư mục khác thì đặt `UX_SHOTS_DIR`.
- Claude xem ảnh, đối chiếu code và `AGENTS.md`, tạo tối đa 20 issue `triage` + `ux`; Claude Triage duyệt như issue khác.

## Chạy trên GitHub Actions

Workflow **SIT** (`.github/workflows/sit.yml`) chạy theo lịch mỗi tuần (02:17 sáng thứ 6 giờ Việt Nam, cả sáu bộ draft, sale-submit, qa, rnd, executor, sla, không bỏ `@gap`) hoặc chạy tay (Run workflow). Khi chạy tay, chọn bộ test bằng ô tick `suite_draft`, `suite_sale_submit`, `suite_qa`, `suite_rnd`, `suite_executor`, `suite_sla` (mọi ô mặc định tắt); tick nhiều ô để chạy nhiều bộ, không tick ô nào thì workflow báo lỗi.

- Secret `SIT_USER_PWD`: mật khẩu dùng chung của các tài khoản `test.*`.
- Input: `base_url`, `grep` (regex tên test), `grep_invert` (vd. `@gap`), `customer_query`.
- Biến Actions dùng lại nếu có: `SIT_API_URL`, `QUOTATION_ATTACHMENTS_BUCKET`.
- Kết quả: artifact `sit-report` (báo cáo HTML, trace, video của test lỗi), giữ 7 ngày. Trace có header Authorization (access token sống khoảng 1 giờ).

## Danh sách case và đối chiếu T19 (#41)

Mỗi test tự xóa nháp nó tạo bằng `DELETE /quotations/{code}` (F1 kiểm thao tác xóa trên UI); Lambda s3 dọn cả file của nháp. Mỗi case tối đa 1 phút, kể cả bước dọn.

**Chiến lược test (2026-12-09, theo `CLAUDE.md`):** validation làm ở unit test (ngoại lệ: case UT không làm được/quá tốn kém/flaky, Claude tự chuyển và liệt kê trong báo cáo để user rà soát); role/quyền ở IT; SIT chỉ giữ UI/UX mà unit test không kiểm được và main flow. Bộ draft còn **4 file, 8 case** (A2; C1, B4, B6, E3, E4 trong b-edit; F1; I1; 3 nháp thật); bộ sale-submit còn 5 case (SS-A1, SS-A2, SS-B1, SS-B4, SS-D2). Mọi case khác đã chuyển unit test, IT hoặc xóa vì đã có tương đương; mã case giữ trong tên unit test để truy vết.

| T19 | Case | Ở đâu |
|---|---|---|
| 1. Chọn file không gửi request | A1 | unit test `SalesImageUpload.test.tsx` («chọn file → onStage …, không gọi API») và `SaleQuoteForm.test.tsx` («chọn file ở màn tạo mới …») |
| 2. Lưu nháp: 1 POST 2 dòng, presign + S3 PUT sau POST, về dashboard ngay, toast, mã mới không cần F5 | A2 | **SIT A2** (5 file, gộp C7); unit test `SaleQuoteForm.draftSave.integration.test.tsx` (1–3) |
| 3. Không trùng | A2, A3 | SIT A2 (1 dòng trên dashboard); A3 → unit test `SaleQuoteForm.test.tsx` («bấm Lưu nháp 2 lần liền …»), I9 cho màn sửa |
| 4. Thiếu khách / liên hệ; giá trị sai rule vẫn lưu | A5, A6, A7, A8 | unit test `SaleQuoteForm.test.tsx` (chưa chọn khách, thiếu liên hệ, «SL = 0 …»), `SaleQuoteForm.draftSave.integration.test.tsx` (10a, 10b), `SaleQuoteForm.validation.integration.test.tsx` (A7) |
| 5. Mở dòng: 1 GET sales, 0 GET attachments | B1 | unit test `SaleQuoteForm.draftSave.integration.test.tsx` (8), `Bm02LineItemsEditor.test.tsx` |
| 6. Dòng không mở: `includesSalesDetail:false`, sales còn | B3 | unit test `SaleQuoteForm.draftSave.integration.test.tsx` (7) |
| 7. Thay ảnh: PUT DB xong mới presign/upload/DELETE S3, ảnh cũ xóa mềm; PUT lỗi thì không request S3 nào | B4, B4b | **SIT B4** (S3 và DB thật); B4b → unit test `draftSaveQueue.test.ts`, `SaleQuoteForm.draftSave.integration.test.tsx` (4, 5, 5b) |
| 8. Xóa rồi chọn lại cùng tên: không DELETE | B5, B5b | unit test `quotationAttachmentUpload.test.ts` («xóa rồi chọn lại cùng tên …»), `SaleQuoteForm.draftSave.integration.test.tsx` («B5b …») |
| 9. Xóa dòng đã mở + thêm dòng: lineNumber 4, line/attachment/object dòng 2 không còn | B6 | **SIT B6** (S3 và DB thật); unit test `SaleQuoteForm.draftSave.integration.test.tsx` (9) |
| 10. Xóa dòng chưa mở: line/attachment không còn (object còn, GAP) | B7 | unit test `SaleQuoteForm.draftSave.integration.test.tsx` (7); kiểm «object S3 còn lại» bỏ (GAP đã chấp nhận, nháp bị xóa thì Lambda s3 dọn cả prefix) |
| 11. «Đang lưu bản nháp…», sau đó form có dữ liệu mới | B8 | unit test `SaleQuoteForm.test.tsx`, `SaleQuoteForm.draftSave.integration.test.tsx` (13) |
| 12. Đóng tab khi upload: hỏi rời trang | B9, B9b | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («B9 …», gồm B9b không job thì không hỏi) |
| 13. Có file chờ: «Lưu & xử lý» vẫn mở, tự tải file lên rồi submit | A9, B10, B11 | unit test `SaleQuoteForm.validation.integration.test.tsx` |
| 14. Tải file ở màn xem và màn sửa | C1 | **SIT C1** (trong `b-edit.spec.ts`, presign get → S3 GET 200 thật) |
| 15. Offline: toast «Thử lại», bật mạng thì lưu được | C5, C9, C9b | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («C9 …», «C9b …»), `api/http.test.ts` (mất mạng) |
| 16. 403 không sang `/shared/forbidden` | C6, C6b | unit test `SaleQuoteForm.draftSave.integration.test.tsx` (12); 403 thật: IT G-api |
| D. Dữ liệu đã lưu | A2, B4, B6 | SIT (qua API đọc) |
| 17. Regression BM02 3 màn | E1–E5 | **SIT E3** (màn xem: điều hướng không treo) và **E4** (header dính + cuộn ngang, layout thật) trong `b-edit.spec.ts`; E1, E2 (mở/thu dòng) → unit test `Bm02LineItemsEditor.test.tsx`; E5 (dung lượng, giờ tải lên) → `SalesImageUpload.test.tsx` |

Ngoài T19:

| Nhóm | Case | Ở đâu |
|---|---|---|
| Lưu nháp | A4 không file: không presign | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («A4 …») |
| Lưu nháp | A10 bỏ file đã stage, Hủy không lưu | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («A10 …») |
| Lưu nháp | B2 chưa đổi: khóa Lưu nháp | unit test `SaleQuoteForm.validation.integration.test.tsx` |
| File | C2 tệp thứ 6, C3 50 MB / 50 MB + 1 byte, C4 `.gif` | unit test `quotationAttachmentUpload.test.ts`, `SalesImageUpload.test.tsx` |
| File | C7 đủ 5 file, tên tiếng Việt chuẩn hóa trong key | **SIT A2** (5 file); `stageSalesAttachments` → `quotationAttachmentUpload.test.ts` |
| File | C8 upload lỗi một phần, Thử lại chỉ upload file lỗi | unit test `draftSaveQueue.test.ts` («upload lỗi 1 file …») |
| Xóa nháp | F1 chủ xóa: 204, mất khỏi dashboard, file S3 được dọn | **SIT F1** |
| Xóa nháp | F2 DIRECTOR/EXECUTOR/QA/R&D/ACCOUNTING, F3 ADMIN: DELETE 403 | IT G-api; nút Xóa nháp ẩn → unit test `quotationListUi.test.tsx` |
| Xóa nháp | F4 Hủy hộp xác nhận | unit test `quotationListUi.test.tsx` |

### V. Validation UI form BM02

`tests/v-form-validation-ui.spec.ts` (V1, V2) đã xóa: validation là unit test `frontend/src/pages/quotation/sales/SaleQuoteForm.validation.integration.test.tsx` (form thật + editor thật, chỉ mock HTTP). Mã case giữ trong tên test: SS-A6 (form trống khóa kèm tooltip; xóa từng trường bắt buộc thì khóa; phủ bì 1 chiều), SS-A3b2 (chỉ lọt lòng), SS-A3c (Bó/pallet), A7 (Số lượng chỉ nhận số), A9/SS-A6b (tệp chờ), B2/SS-B3 (sửa nháp thiếu dữ liệu), SS-B5 (xóa tệp đã lưu), B10. Tệp (số lượng, dung lượng, định dạng) ở `quotationAttachmentUpload.test.ts` và `SalesImageUpload.test.tsx`; thiếu liên hệ ở `SaleQuoteForm.test.tsx`.

## Case bất thường

### G. Quyền theo role (`@role`), trên một nháp của Sales

Role và quyền không kiểm ở SIT. Từ 2026-12-09 `tests/g-roles.spec.ts` (G-{role} UI, 6 role) đã xóa:

| Case cũ | Thay thế |
|---|---|
| G-{role} UI: `/quotations/new`, `/edit` → `/shared/forbidden` | unit test `auth/routeAccess.test.ts`; một role đại diện ở SIT SS-D2 (EXECUTOR) |
| G-{role} UI: danh sách không có nháp, không có nút Xóa nháp | IT `it/tests/draft/g-roles.spec.ts` (G-list) và unit test `quotationListUi.test.tsx` (F2/F3) |
| G-{role} UI: màn xem báo không tìm thấy, không lộ dữ liệu | IT G-api (GET nháp → 404); phần màn «không tìm thấy» là unit test I7 |
| G-api, G-own, G-s3, G-intact | IT `it/tests/draft/g-roles.spec.ts` |

### H. API bất thường (Sales gọi thẳng API, bỏ qua UI)

| Case | Nội dung |
|---|---|
| H1 | Không token: tạo, sửa, xóa, đọc, presign → 401; token giả → 401 (gộp H2 cũ) |
| H3 | 32 body sai → 400, không tạo nháp: body không phải object; thiếu/sai uuid `customerId`, `contactId`; `lineItems` thiếu, không phải mảng, quá 200 dòng; `lineNumber` 0, âm, chữ, trùng; `includesSalesDetail` sai kiểu; file: quá 5, trùng tên, size 0/thập phân/quá 50 MB, `.gif`, `.exe`, mime lệch đuôi, thiếu mime, tên có `/`, `..`, rỗng, dấu cách, `--`, bắt đầu `.`, quá 120 ký tự |
| H3c | `@slow`, chỉ chạy khi `SIT_SLOW=1`. 200 dòng (mức tối đa QUO-017): POST 201 và PUT 200, đọc lại đủ 200 dòng đúng thứ tự |
| H3b | `salesLineNote` (ghi chú theo dòng) > 4000 và `itemName` > 500 ký tự vẫn lưu 201, giá trị được giữ |
| H4 | Khách không tồn tại, liên hệ không tồn tại, liên hệ của khách khác, khách không thuộc Sales → 400, không tạo nháp |
| H5 | Mã sai định dạng → 400; mã không tồn tại → 404 (GET, PUT, DELETE, GET sales); báo giá đã gửi: PUT, DELETE → 409 (gộp H7 cũ). Sales test chưa có báo giá đã gửi thì `nonDraftOf` tạo một báo giá qua API rồi gửi; báo giá này giữ lại cho các lần chạy sau |
| H6 | PUT body sai trên nháp thật → 400, nháp không đổi; xóa rồi xóa lại / sửa / đọc → 404 |
| H8 | Presign sai (action, bucket, key ngoài prefix, traversal, `/` đầu, `\`, thiếu/0/âm contentLength, thiếu contentType) → 400 |
| H9 | S3 từ chối upload khác dung lượng đã ký và URL dùng cho key khác |

### I. UI bất thường (Sales)

| Case | Nội dung | Ở đâu |
|---|---|---|
| I1 | Chưa đăng nhập: màn tạo/sửa/dashboard → trang đăng nhập, không gọi API | SIT `tests/i-ui-abnormal.spec.ts` (phiên thật, không tốn quota) |
| I2 | API 401 khi lưu → app đăng xuất về trang đăng nhập | unit test `api/http.test.ts` |
| I3 | Server 500 khi tạo: toast «Thử lại», không «Mở nháp»; Thử lại tạo đúng 1 nháp | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («I3 …») |
| I4 | Presign 500 / S3 PUT 403: nháp vẫn lưu, toast nêu tệp chưa tải, Thử lại chỉ upload tệp lỗi | unit test `lib/draftSaveQueue.test.ts` («upload lỗi 1 file …») |
| I5 | Thay ảnh mà xóa object cũ lỗi: vẫn báo thành công | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («I5 …») |
| I6 | Sửa nháp đã bị xóa ở nơi khác: PUT 404, toast lỗi; Thử lại vẫn 404, không tạo nháp thay thế | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («I6 …») |
| I7 | Màn sửa với mã không tồn tại → không tìm thấy | unit test `SaleQuoteForm.draftSave.integration.test.tsx` («I7 …») |
| I8 | Màn sửa của báo giá đã gửi → chuyển về màn xem | unit test `SaleQuoteForm.test.tsx` («edit mode redirects to view …») |
| I9 | Bấm đúp Lưu nháp ở màn sửa → 1 job | unit test `SaleQuoteForm.test.tsx` («I9 …») |
| I10 | POST đã lưu ở server nhưng mất phản hồi, Thử lại → chỉ 1 nháp (cùng `clientRequestId`) | unit test `lib/draftSaveQueue.test.ts` («create lỗi rồi Thử lại …»); phía backend ở IT |

`@gap`: case kỳ vọng theo rule/đặc tả nhưng code hiện chưa đáp ứng. Chạy `--grep-invert @gap` để xem phần còn lại.

## sale-submit: Sales gửi báo giá bằng «Lưu & xử lý»

Phủ hai đường: tạo mới rồi «Lưu & xử lý» (`POST /quotations` rồi `POST …/submit`) và sửa nháp rồi «Lưu & xử lý» (`PUT` rồi `POST …/submit`). Form BM02 được điền hoàn toàn qua UI (`lib/sale-submit.ts`, `fillLineViaUi`). Phạm vi sau submit chỉ là chuyển giao (QA/R&D thấy task pending, role khác chỉ đọc); xử lý tiếp của QA/R&D thuộc SIT khác.

**Điều kiện chạy**
- Tài khoản `sales2=test.sales2@inla.vn` (nhóm SALES) trong `env/dev/.accounts`, tạo trước khi chạy. Thiếu thì chỉ các case dùng Sales thứ hai báo lỗi rõ ràng.
- **Khách SIT riêng** «SIT sale-submit» (2 liên hệ, quan hệ với `sales`): ADMIN tạo ở lần chạy đầu, các lần sau dùng lại và đưa về trạng thái chuẩn trước mỗi file. Khách không xóa được.
- **Liên hệ của khách SIT:** liên hệ đã khóa không mở lại được (API không có activate), nên SS-E contact-inactive và no-primary khóa một **liên hệ tạm** «SIT tạm …» (tạo trong `beforeAll` hoặc trong case), không khóa hai liên hệ cố định. Mỗi lần chạy để lại 3 liên hệ tạm đã khóa (thêm 1 của SS-E contact-move-blocked).
- **Khách SIT thứ hai** «SIT sale-submit khác» (MST `9999000002`, 1 liên hệ chính, không gán cho Sales): ADMIN tạo ở lần chạy đầu rồi dùng lại; chỉ để có liên hệ thuộc khách khác cho SS-E contact-*.
- **Chọn ô trên form BM02:** theo `data-testid` do frontend gắn (`bm02-{số dòng}-{trường}`, `quote-customer`, `quote-contact`, `quote-save-draft`, `quote-submit`), không theo nhãn. Banner lỗi của form là `quote-error` (role `alert`). Đổi tên trường ở frontend phải giữ id.
- **Dọn dữ liệu:** báo giá đã gửi không xóa được. Cuối mỗi file (`afterAll`, song song) ADMIN gọi `cancel`; nháp còn lại thì Sales chủ xóa. Phần UI còn lại ở SIT (SS-A1, SS-A2, SS-B1, SS-B4, SS-D2) chỉ để lại vài báo giá `cancelled`; phần lớn báo giá của bộ này nay do IT dựng.
- **Thời gian:** nháp và báo giá dùng chung của mỗi file (B, C, D, E, G) dựng song song một lần trong `beforeAll` (timeout riêng); case gọi API qua phiên dùng lại theo role (`lib/prepare.ts`). Case API tối đa **20 giây**, case điền form qua UI tối đa **45 giây**.

| Nhóm | Nội dung |
|---|---|
| SS-A | Tạo mới → «Lưu & xử lý», gộp để tiết kiệm quota: SS-A1 + SS-A8 (1 dòng qua UI: 1 POST tạo rồi 1 submit; sau khi gửi F5, /edit không sửa được, dashboard có dòng báo giá); SS-A2 + SS-A4 (3 dòng phủ tổ hợp 3/5/7 lớp, nhánh có điều kiện, chỉ 2 chiều phủ bì, pallet; chọn liên hệ phụ thì snapshot đúng người đó). Validation UI của form (nút khóa, tooltip, ô số, tệp chờ) là unit test `SaleQuoteForm.validation.integration.test.tsx`; A5 bấm đúp và A7 khách inline là unit test |
| SS-B | Sửa nháp → «Lưu & xử lý», gộp để tiết kiệm quota: SS-B1 + SS-B2 + SS-B6 một lần gửi (nháp đủ dữ liệu: nút bật khi chưa sửa gì, không đòi dirty; sửa tên SP; xóa dòng 2 và thêm dòng mới; 1 PUT rồi 1 submit, số dòng 1 và 3, REV-01 khớp); SS-B4 + SS-B5 một lần gửi (nháp có 2 file, xóa một file thì khóa nút, Lưu nháp rồi mới gửi, file còn lại vẫn gắn và tải được). Khóa nút theo tệp chờ và tooltip (SS-B3, B10, xóa tệp đã lưu) là unit test `SaleQuoteForm.validation.integration.test.tsx` |
| SS-C | Dữ liệu sau submit qua API: trạng thái, snapshot khách/liên hệ, 1 task chung `qa_rnd_review` SLA 5 giờ (in_progress), REV-01, sự kiện workflow, gửi lần 2/PUT/DELETE → 409, 200 dòng (mức tối đa) gửi qua API và REV-01 đủ 200 dòng |
| SS-D | Chuyển giao: 7 role đọc được; QA, R&D cùng thấy task chung `qa_rnd_review` trong hộp việc; sales2 không thấy; UI chỉ đọc: D2 một role đại diện `executor` (cũng kiểm `/quotations/new` → `/shared/forbidden`), là case nối dây role duy nhất ở SIT; D3 (Sales chủ xem) gộp vào SS-A8; từng role do `routeAccess.test.ts` và IT |
| SS-E | Validation backend khi submit (khoảng 30 case: lưu nháp phải 201 vì nháp không kiểm nghiệp vụ, rồi submit 400 và nháp nguyên vẹn), lọt lòng thiếu 1 chiều vẫn gửi được, số màu 8 và nháp sai nhiều rule cùng lúc vẫn lưu 201 (submit mới 400), khách/liên hệ bị khóa, liên hệ thuộc khách khác (tạo nháp 400, PUT 400, chuyển liên hệ đang được nháp dùng 409) |
| SS-F | Quan hệ Sales–khách phải còn hiệu lực lúc tạo, lưu nháp và gửi: mất quan hệ → 400 `CUSTOMER_NOT_ASSIGNED`. Chỉ còn ở bộ IT; phần UI (F5, toast có tên khách) là unit test `SaleQuoteForm.test.tsx` |
| SS-G | Ma trận role: 6 role × 5 endpoint × 2 trạng thái → 403; sales2 → 404; không token và token giả → 401; chủ trên báo giá đã gửi; `resubmit/submit` trên nháp NEW → 400 (bộ IT). Phần UI đã bỏ khỏi SIT: từng role do `routeAccess.test.ts`, `quotationAccess.test.ts`; một role đại diện ở SS-D2 (EXECUTOR) |
| SS-H | Đã chuyển hết sang unit test (`SaleQuoteForm.test.tsx`: H1, H2, H3, H6, H7; `api/http.test.ts`: 401 đăng xuất, mất mạng). SIT không còn case H |
| SS-I | Hai submit song song qua API (1 thành công, 1 conflict, đúng 1 task/1 revision) ở bộ IT; case hai tab (I2) là unit test |

**Rule lưu nháp (quyết định 2026-12-05):** không rule nào chặn lưu nháp (độ đầy đủ, nghiệp vụ, khoảng giá trị, độ dài, cặp cờ, bắt có dòng). Ngoại lệ duy nhất: khách + liên hệ. Giữ vì là giới hạn bảo mật/hợp đồng: quyền Sales và quan hệ Sales–khách, hình dạng body, UUID, `lineNumber` duy nhất, file đính kèm, tối đa 200 dòng, sai kiểu JSON → 400. Mọi rule giá trị chỉ áp khi submit.

Hiện không có case `@gap` nào (cả hai bộ). Các case từng chờ sửa (SS-G `resubmit/submit` trên nháp NEW, SS-H1, SS-H7, SS-E paper, flute-layer, colors-range, multi-invalid, pallet-both, A8, H3b của bộ Lưu nháp) đã pass trên dev ngày 2026-12-07. Case mới kỳ vọng theo quyết định mà code chưa đáp ứng thì gắn `@gap` vào tên test và liệt kê ở đây; sửa xong thì gỡ tag và xóa khỏi danh sách.

## qa: QA lưu tiêu chuẩn kỹ thuật (QUO-06)

QA lưu tiêu chuẩn kỹ thuật cho mọi dòng bằng một `PUT /quotations/{code}/qa` (`QaSaveRequest` trong `backend/quotation/openapi.yaml`). Kiểm kết quả qua API đọc (`GET …/line-items/{n}/qa`, audit `GET /quotations/{code}/history`), không truy vấn DB. Bộ này không có case R&D. Helper ở `lib/qa.ts`.

**Điều kiện chạy**
- Dùng khách SIT «SIT sale-submit» như bộ sale-submit (`useSitCustomer`).
- **Dữ liệu:** mỗi case nhóm A, B, D có một báo giá đã gửi (`qa_rnd_review`) riêng, 1–4 dòng 2/3/5/7 lớp tùy case, nhưng mọi báo giá của một file được dựng song song một lần trong `beforeAll` (`createQaQuotations` + `prepared`), không trong case. QA-A4 tự tạo nháp. Nhóm C dùng chung một báo giá 2 dòng. Gọi API bằng phiên dùng lại theo role (`apiSession`), case UI mở page riêng. Cuối file ADMIN `cancel`: mỗi lần chạy để lại khoảng 30 báo giá `cancelled` trên dev và tốn chừng ấy mã trong quota 999.
- **Chọn ô trên form QA:** theo `data-testid` do frontend gắn (`qa-…`), không theo nhãn. Trước khi gõ, test chờ dòng tải xong (`aria-busy` của thân dòng hết) và không có lỗi tải `qa-line-error-{n}`. Không chờ theo thời gian.
- Mỗi case tối đa **20 giây** (phần dựng dữ liệu nằm trong `beforeAll`, timeout riêng). Phần UI của bộ qa chỉ còn QA-D3 và QA-D9 (role rnd): `beforeAll` dựng 2 báo giá.

| Nhóm | Nội dung |
|---|---|
| QA-A | Quyền: QA lưu `qa_rnd_review` → 200; role khác (kể cả ADMIN) → 403; không token → 401; nháp → 404; đã cancel → 409; presign section `qa` → 403 mọi role; QA start/complete task chung → 403 |
| QA-B | Dữ liệu: lưu đủ field theo N lớp (2, 3, 5, 7), audit chỉ dòng đổi, ghi đè bộ giấy, 5 bộ đúng thứ tự, Không chống thấm → TC null, payload tối thiểu, field đã bỏ bị bỏ qua, `includesQaDetail` false/vắng, response = dữ liệu đã lưu |
| QA-C | Một test, gửi song song: 31 body sai → 400 và không ghi (Bục, Nén, Chống thấm, TC, kết cấu giấy, số lớp, `lineNumber`, `lineItems`, `includesQaDetail`, atomic nhiều dòng) |
| QA-D | Form QA trên UI thật: QA-D3 (prefill từ Sales, một PUT, tải lại vẫn còn, API khớp) và QA-D9 chỉ role `rnd` (nối dây thật tab QA/R&D chỉ xem; 5 role còn lại là `routeAccess.test.ts` và «testid SIT ở chế độ %s»). Đã chuyển unit test `QuoteQaPage.test.tsx`: D1 (đủ field), D2 (N cột lớp giấy), D4 (dirty), D5 (lỗi trước khi lưu), D6 (giới hạn 5 bộ), D7 (Chống thấm 4 lựa chọn, Không chống thấm), D8 (ⓘ Sales), D10 (dòng đang tải) |

Hiện không có case `@gap` nào trong bộ qa.

## rnd: R&D lưu dữ liệu theo SKU, tệp R&D, Hoàn thành (QUO-07)

R&D lưu mọi dòng bằng một `PUT /quotations/{code}/rnd` (`RndSaveRequest`, cờ `includesRndDetail`), tải tệp section `rnd` (presign → PUT S3 → confirm, tối đa 10 tệp mỗi SKU) rồi Hoàn thành task chung `qa_rnd_review`. Kiểm kết quả qua API đọc: `GET …/line-items/{n}/rnd` (dữ liệu, 7 bảng in và `attachments` của dòng, như Sales), history, hộp việc `GET /tasks`. Không truy vấn DB. Helper ở `lib/rnd.ts`.

**Điều kiện chạy**
- Dùng khách SIT «SIT sale-submit» như bộ sale-submit (`useSitCustomer`).
- **Dữ liệu dựng một lần mỗi file** (`prepared` trong `lib/rnd.ts`: `beforeAll`, chạy song song, timeout riêng 10 phút), mỗi case chỉ còn phần kiểm:
  - RND-A: 7 báo giá 1 dòng, mỗi trạng thái một báo giá, đi luồng thật (R&D Hoàn thành, EXECUTOR nhập giá + tệp tổng hợp + Hoàn thành, DIRECTOR quyết định, ADMIN cancel). Ma trận quyền, 401/404 và case chỉ đọc dùng chung.
  - RND-B: một báo giá 3 dòng dùng chung; mỗi case tự ghi rồi tự đọc lại.
  - RND-C: một báo giá 2 dòng đã lưu hợp lệ; mọi case bị chặn nên không đổi dữ liệu.
  - RND-D: một báo giá 7 dòng cho các case tệp (mỗi case dòng riêng), một nháp, và mỗi case Hoàn thành một báo giá có sẵn điều kiện tiền đề (QA, R&D, tệp).
  - RND-E: chỉ còn E3, E10, E11, mỗi case UI một báo giá riêng (3 báo giá), dựng song song cùng lúc.
- Gọi API bằng phiên dùng lại theo role (`rolePage`/`asRole`/`eachRole`: mỗi role một context mở sẵn), không mở context cho từng lần gọi. Case UI vẫn mở page riêng.
- Mỗi lần chạy để lại khoảng 32 báo giá (ADMIN cancel khi dọn) và tốn chừng ấy mã trong quota 999. Case fail làm worker khởi động lại nên `beforeAll` của file đó dựng lại dữ liệu.
- Case đếm giới hạn tệp và luật loại / dung lượng chỉ gọi confirm (`confirmOnly`), không tải tệp thật; case luồng chính tải thật lên S3.
- **Chọn ô trên form R&D:** theo `data-testid` `rnd-…`. Trước khi gõ, test chờ dòng tải xong (`aria-busy` của `rnd-line-body-{n}` hết) và không có lỗi tải `rnd-line-error-{n}`.
- Mỗi case tối đa **20 giây** (RND-E11 30 giây: hai lần Hoàn thành qua UI và tải lại trang). Case `@slow` (RND-B11, báo giá 200 dòng) không chạy mặc định; chạy bằng `SIT_SLOW=1 npx playwright test --project rnd --grep @slow`.

| Nhóm | Nội dung |
|---|---|
| RND-A | Quyền và trạng thái: ma trận 7 role × 7 trạng thái cho `PUT /rnd` (`@role`); không token → 401; đọc `GET …/rnd` theo role (nháp chỉ Sales chủ), dòng lạ 404, `lineNumber` sai 400; QA và R&D không ghi đè nhau; route cũ (`PUT …/line-items/{n}/rnd`, `development-minutes`) → 404; presign / confirm / xóa tệp `rnd` chỉ R&D (ADMIN 403), sau Hoàn thành 403/409; Hoàn thành: role khác 403, lần hai 409, nháp 404; EXECUTOR / DIRECTOR / ACCOUNTING đọc được dữ liệu và tệp R&D sau Hoàn thành |
| RND-B | Dữ liệu: đủ field + 7 bảng in, audit chỉ dòng đổi và đúng người R&D, ghi đè toàn bộ, `includesRndDetail` false/vắng, response = dữ liệu đã lưu, chi phí 0 / thập phân / chuỗi số, nhiều SKU không lẫn, biên pallet / Trame / Anilox, chữ (khoảng trắng, tiếng Việt, xuống dòng, 5000 ký tự), bảng in thiếu / lộn thứ tự, 200 dòng (`@slow`), 400 không ghi gì |
| RND-C | Một test (trừ RND-C-msg), gửi song song: khoảng 50 body sai → 400 và không ghi (chi phí, phương án SX, NUL, pallet, Anilox, Trame, bảng in, tập dòng, `includesRndDetail`, atomic), kèm message tiếng Việt theo dòng |
| RND-D | Tệp: tải thật và tải về, tối đa 10 mỗi SKU (tệp 11 → 409, tính riêng từng SKU), phân vùng khác 5, loại / dung lượng tệp, xóa và tải lại cùng tên. Hoàn thành: đủ điều kiện → `executor_consolidation` + sự kiện + hộp việc + QA/R&D 409; thiếu tệp (gộp nhiều dòng), tệp đã xóa không tính, QA sai, R&D sai, thứ tự kiểm QA → R&D → tệp |
| RND-E | Form R&D trên UI thật: chỉ còn E3 (điền mới qua UI → API khớp), E10 (tải lên và xóa tệp thật lên S3), E11 (Hoàn thành: thiếu tệp → banner lỗi; dirty → PUT rồi complete → về danh sách; mở lại chỉ xem). Đã chuyển unit test `QuoteRndPage.test.tsx`: E1 (đủ field), E2 (Lưu chỉ bật khi dirty), E4/E5 (luật Trame 50…100, Anilox chỉ số tối đa 4, phương án trống), E6 (đang tải), E7 (lỗi tải + Thử lại), E8 (đóng/mở giữ chữ), E9 (ⓘ Loại sóng, ảnh pallet), E10b (toast quá 10 tệp), E12 (role khác chỉ xem, 6 role → `routeAccess.test.ts` và «QA xem form R&D chỉ đọc»), E13 (In form R&D, `window.print`) |

Ngoài bộ này: snapshot `quotation_cycle_attachments` (không có API đọc), tệp của chu kỳ trước khi gửi lại, chi phí R&D ở bảng giá Executor (làm trong SIT executor). Tab Files chưa kiểm vì backend chưa có `GET /quotations/{code}/attachments`.

## executor: EXECUTOR tổng hợp đơn giá theo SKU, Hoàn thành (QUO-08)

EXECUTOR lưu header (VAT, điều khoản thanh toán, điều kiện giao hàng, ghi chú) và mọi SKU bằng một `PUT /quotations/{code}/executor/consolidation` (`ExecutorSaveRequest`, cờ `includesExecutorDetail`), đọc từng SKU qua `GET …/line-items/{n}/executor` (kèm chi phí bản in / khuôn của R&D, chỉ đọc), rồi Hoàn thành `POST …/tasks/executor_consolidation/complete`. Nhập giá = duyệt SKU; từ chối SKU cần lý do. Hoàn thành kết thúc chu kỳ: ≥ 1 SKU có giá → `approved`, mọi SKU từ chối → `rejected` (không qua Giám đốc). Kiểm qua API đọc, không truy vấn DB. Helper ở `lib/executor.ts`.

- **Dữ liệu dựng một lần mỗi file** (`prepared`: `beforeAll`, song song): báo giá 3 SKU (UI: 2 SKU; SIT chỉ còn EXEC-E3, một báo giá) đi luồng thật QA → R&D Hoàn thành (`createExecutorQuotation`), mỗi case một báo giá; EXEC-A dùng 6 báo giá 1 dòng, mỗi trạng thái một báo giá. Mỗi lần chạy để lại khoảng 20 báo giá trên dev; báo giá đã `approved` / `rejected` không cancel được nên giữ nguyên.
- Mỗi case API tối đa **20 giây**; case UI (EXEC-E3) 45 giây.

| Nhóm | Nội dung |
|---|---|
| EXEC-A | Quyền và trạng thái: ma trận 7 role × 6 trạng thái cho PUT và Hoàn thành (`@role`; role khác kể cả ADMIN 403, nháp 404, trạng thái khác 409); đọc `GET …/executor` mọi role, nháp chỉ Sales chủ, dòng 99 → 404; sau R&D Hoàn thành task executor `in_progress` có `startedAt`; route `…/director/decision` → 404 |
| EXEC-B | Dữ liệu: response chỉ dòng `true`, dòng `false` giữ nguyên, header ghi đè (thiếu field = xóa); `null` xóa, VAT null → 10, dòng vắng cờ = `true`; chi phí R&D đúng; lưu sau ghi đè lưu trước |
| EXEC-C | Lưu: sai tập dòng / kiểu / độ dài → 400, không ghi gì; đúng biên 4000 / 500 ký tự lưu được; giá 0, giá âm, từ chối thiếu lý do, từ chối kèm giá, VAT 500 vẫn lưu được |
| EXEC-D | Hoàn thành: sai luật → 400 liệt kê mọi lỗi, không đổi trạng thái; 1 giá + 2 từ chối → `approved` (`not_updated`, sự kiện `approve`, mở task `sales_closing` 24h); mọi SKU từ chối → `rejected` (ghi chú = lý do SKU đầu, task `sales_closing` 2h); Hoàn thành lần 2 / Lưu sau Hoàn thành → 409 |
| EXEC-E | Form UI trên UI thật, một case EXEC-E3 (gộp EXEC-F4): nhập giá, Từ chối SKU (ô Price thành ô Lý do, Hoàn thành tắt), nhập lý do, Hoàn thành → `approved`, về danh sách, thêm bước tải tệp EXECUTOR thật lên S3. Đã chuyển unit test `QuoteConsolidationPage.test.tsx`: E1 (chi phí R&D trên hàng, GET dòng và tệp), E2 (Lưu chỉ bật khi dirty, giá 0, một PUT), E4 (role khác chỉ đọc, `it.each` 5 role) và phần role của F4. «Báo cáo không còn Tổng giá trị Won» (từ E4) không còn test nào giữ (chuỗi đã bỏ khỏi `frontend/src` và API) |

## sla: cấu hình SLA của Admin (ADM-06..08)

ADMIN xem, lưu và xem lịch sử cấu hình SLA qua `/sla-configurations` (`GET`, `POST`, `GET …/history`; module `backend/configuration`). Mỗi lần lưu là một phiên bản có thời điểm hiệu lực; task tạo sau hiệu lực dùng giá trị mới, task đã tạo giữ bản chụp. Kiểm qua API đọc, không truy vấn DB.

- Bộ này **đổi cấu hình SLA dùng chung của dev**: đọc giá trị gốc khi bắt đầu, khôi phục ngay trong case đổi giá trị (SLA-A4, A7, A8) và kiểm lại trong `afterAll`. Trước khi đổi hoặc khôi phục, case chờ (poll API) tới khi không còn phiên bản «đã lên lịch», để phiên bản đến hạn sau không ghi đè giá trị vừa lưu; bộ chỉ lên lịch ≤ 30 giây. SIT chạy một worker nên không có case nào của bộ khác tạo task trong lúc giá trị đang đổi.
- Mỗi lần chạy để lại 4 báo giá cancelled và khoảng 11 phiên bản cấu hình (bảng phiên bản là lịch sử, INSERT-only).
- Một số case bộ khác (SS-C3, `expectSubmitted`) kỳ vọng task `qa_rnd_review` 5 giờ: đúng khi cấu hình dev giữ 5 giờ luồng Mới.

| Case | Nội dung |
|---|---|
| SLA-A1 | Role khác ADMIN (`@role`): xem / lưu / lịch sử → 403; không token → 401; không phiên bản nào được ghi |
| SLA-A2 | ADMIN xem: đúng 2 công đoạn (`qa_rnd_review`, `executor_consolidation`), ngưỡng 50%, giờ > 0 |
| SLA-A3 | Dữ liệu sai → 400 (công đoạn đã bỏ / trống, thiếu giờ, giờ 0 / âm / chuỗi / 3 chữ số thập phân / quá 8760, hiệu lực ở quá khứ / quá 1 năm / không có múi giờ); cấu hình không đổi |
| SLA-A4 | Lưu giá trị mới hiệu lực ngay → báo giá gửi sau có task dùng giờ mới (deadline = bắt đầu + giờ); báo giá gửi trước giữ giờ cũ; lịch sử: phiên bản mới `active`, người lưu = ADMIN, giá trị trước = giá trị gốc; khôi phục |
| SLA-A5 | (SIT, main flow SLA trên UI thật) UI: `/admin/sla` có 2 dòng (không còn công đoạn «Tiếp nhận»), Sửa điền sẵn giá trị, Lưu → `POST` 201 đúng body, về bảng; Lịch sử hiện người lưu và «Đang áp dụng» |
| SLA-A6 | Lên lịch sau 30 giây: phiên bản nằm ở `scheduled`, phiên bản đang dùng chưa đổi, lịch sử `state = scheduled` |
| SLA-A7 | Đổi giờ cả 2 công đoạn: báo giá qua QA → R&D Hoàn thành có task `executor_consolidation` dùng giờ luồng Mới của «Tổng hợp báo giá»; EXECUTOR từ chối → Sales Re-submit → task `qa_rnd_review` của chu kỳ mới dùng giờ luồng Re-submit; khôi phục |
| SLA-A8 | Lên lịch giá trị mới sau 15 giây → poll tới khi thành phiên bản đang dùng (hết ở `scheduled`, lịch sử `active`, giá trị trước = gốc); báo giá gửi sau dùng giá trị đó; khôi phục |
| SLA-A9 | Đã chuyển unit test `frontend/src/pages/admin/SlaConfigPage.test.tsx` («SLA-A9 …»): công đoạn không hợp lệ → «Không tìm thấy công đoạn cần sửa.»; giờ trống / 0 / âm / chữ / 3 chữ số thập phân / quá 8760 và hiệu lực trống / quá khứ / quá 1 năm → đúng thông báo dưới đúng ô, không gọi `POST`; nhập «,» thập phân → đúng số. SIT không còn A9 |
