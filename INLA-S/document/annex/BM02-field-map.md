# BM02 → INLA-S field map (Sales request / line items)

Reference: `document/reference/BM02-QT01-BH/`.  
API naming: **camelCase**. DB: **snake_case** trên `quotation_line_items` trừ khi ghi chú khác.

## Ownership (MVP sau BM02)

| Vùng BM02 | Owner nhập (draft) | Owner chuẩn hóa sau Submit |
|-----------|-------------------|---------------------------|
| Mã SP, tên, kích thước, lớp, sóng, SL, giao, ghi chú dòng | **Sales** | RO |
| Bao gói / vận chuyển / % phủ mực | **Sales** (theo BM02) | RO |
| Độ bục / nén / kết cấu giấy chi tiết | **Sales pre-fill** (optional) | **QA** authoritative (`quotation_line_items_qa`: Bục, Nén, Trọng lượng, Kết cấu giấy 1..5 — Data Field Spec §4) |
| Đơn giá | — | **EXECUTOR** (`unit_price`) |

## Header (quotation / cycle)

> **Không follow phần header của template BM02.** BM02 là form khách hàng dùng trước đây và được giữ làm tài liệu tham khảo. Khi thiết kế phần mềm, khách hàng đã quyết định bỏ phần header vì không còn cần thiết (2026-12-06). Phần mềm chỉ giữ khách hàng, người liên hệ và Số YCBG (= mã báo giá); các ô header khác không có trên UI, API hay DB. Ghi chú và nơi giao nhập theo từng dòng (bảng 1).

| BM02 | Spec ID | API / DB | Bắt buộc Submit |
|------|---------|----------|-----------------|
| Tên khách hàng | SAL-01 | `customerId` | Có |
| Người liên hệ | SAL-02 | `contactId` | Điều kiện |
| Số …/YCBG | SAL-07 | **= mã báo giá**: `quotation.code` / `quotations.quotation_code` (`QUO-YYMMDD-XXX-NNN`, hệ thống cấp khi tạo nháp). Không có field hay cột riêng (cột cũ `customer_request_no` đã xóa ở `042`) | System |
| Ghi chú chung footer | SAL-03 | **Không dùng** (cột `sales_note` đã xóa ở `049`) | — |
| Mô tả in chung | SAL-19 | **Không dùng** (cột `printing_description` đã xóa ở `049`) | — |

## Bảng 1 — per `quotation_line_items`

| BM02 | Spec ID | Column / API | Kiểu | Submit |
|------|---------|--------------|------|--------|
| STT | LIN-00 | `line_number` | int | System |
| SAPCODE | LIN-01b | `sap_code` | text | Không |
| TÊN SẢN PHẨM | LIN-02 | `item_name` | text | Có |
| Quy cách lọt lòng D×R×C | LIN-04i…06i | `inner_length_mm`, `inner_width_mm`, `inner_height_mm` | numeric | Có * |
| Quy cách phủ bì D×R×C | LIN-04o…06o | `outer_length_mm`, `outer_width_mm`, `outer_height_mm` | numeric | Có * |
| LỚP | LIN-10 | `layer_count` | int | Có |
| SÓNG | LIN-03 | `flute_type` | text | Có |
| Loại thùng | SAL-L04 | `box_category` | text (label VN) | Có |
| Kiểu dáng thùng | SAL-L05 | `box_style` | text | Có |
| Độ bục có driver | SAL-L11a | `burst_with_driver_note` | text (kgf/cm²) | Có |
| Độ bục không driver | SAL-L11b | `burst_without_driver_note` | text | Không (UI ẩn) |
| Độ nén | SAL-L12 | `compression_strength_note` | text (kgf/cm²) | Có |
| Trọng lượng (gam) | LIN-11 | `product_weight_g` | int | Có |
| Số màu mực | LIN-12 | `print_color_count` | int 0–7 | Có |
| Kết cấu giấy (text) | SAL-L13 | `paper_structure_note` | text | Có |
| Số lượng | LIN-08 | `quantity` | int | Có |
| Địa điểm giao hàng | LIN-14 | `delivery_location` | text | Có |
| Ghi chú dòng | LIN-09s | `sales_line_note` | text | Không |

\* Submit: **inner đủ 3 cạnh > 0** **hoặc** **outer ≥ 2 cạnh > 0** (không partial inner/outer). Legacy `length_mm`/`width_mm`/`height_mm` mirror inner khi inner đủ; khi chỉ outer thì DB ghi mirror từ outer (`bm02Dimensions.legacyMirrorForDb`).

## Sản xuất / mô tả — per `quotation_line_items` (`023`)

| BM02 | API (camelCase) | Column | Kiểu | Submit |
|------|-----------------|--------|------|--------|
| Chống thấm | `moistureResistance` | `moisture_resistance` | text (4 literal UI) | Có |
| TC chống thấm | `moistureResistanceTc` | `moisture_resistance_tc` | int | Có khi có chống thấm |
| Cán màng | `laminationKind` (`lamination` alias) | `lamination_kind` | text (4 literal UI) | Có |
| TC cán màng | `laminationSpec` (`laminationTc` alias) | `lamination_spec` | text | Có khi có cán |
| Phủ ngoài | `outerCoating` | `outer_coating` | text | Không (bỏ bắt buộc 2026-12-11; có phủ ngoài thì TC `outerCoatingSpec` bắt buộc) |

`lamination_kind` — **not** RND `film_lamination`; Sales UI only.

## Bảng 2 — per line (`quotation_line_packaging` hoặc cột mở rộng line)

| BM02 | Spec ID | Column / API | Kiểu | Submit |
|------|---------|--------------|------|--------|
| Số thùng/bó | LIN-20 | `units_per_bundle` | int | Không |
| Số bó/pallet | LIN-21 | `bundles_per_pallet` | int | Không |
| Chất pallet & cột đai | LIN-22a | `pallet_stack_strapped` | bool | Không |
| Chất pallet & không cột đai | LIN-22b | `pallet_stack_unstrapped` | bool | Không |
| Cuốn màng co | LIN-23a | `shrink_wrap` | bool | Không |
| Không cuốn màng co | LIN-23b | `no_shrink_wrap` | bool | Không |
| % phủ mực | LIN-24 | `ink_coverage_band` | enum `le_30`\|`le_50`\|`le_70`\|`le_100` | Có khi `print_color_count` > 0 |

Validation: tối đa một trong các cặp mutually exclusive (strapped/unstrapped, shrink/no shrink) được chọn “đúng” (app). DB: `ink_coverage_band` NULL khi `print_color_count` = 0 (`023`).

## GET `QuotationDetailResponse.lineItems[]` (BM02 UI aggregate)

Mỗi phần tử:

| Root | Nội dung |
|------|----------|
| `id`, `lineNumber` | Join QA/RND/Executor theo dòng |
| `salesData.productSpec` | Bảng tóm tắt + mô tả SP + `deliveryLocation`, `salesLineNote` |
| `salesData.technicalSpec` | Thông số kỹ thuật |
| `salesData.manufacturalSpec` | Sản xuất (`printColorCount`, `inkCoverageBand`, chống thấm, cán màng, phủ ngoài) |
| `salesData.packageSpec` | Đóng gói / vận chuyển |
| `executionData` | PR1 — `unitPrice`, `lineRemark` (flat trước đây trên line) |
| `qaData` / `rndData` / `approvalData` | PR1 `null`; cycle-level `qaData.qaLineData[]` giữ song song |

Write (POST/PATCH draft): flat `LineItemSalesInput` → DB header + 4 `quotation_line_sales_*` + `quotation_line_execution`.

Read (GET / submit validate): `quotation_line_items_flat_v` (tạm; roadmap explicit JOIN).

## Deprecated / giữ tương thích

| Cũ | Mới |
|----|-----|
| Flat `lineItems[]` trên GET | `QuotationLineItem` + `salesData.*` |
| `length_mm`, `width_mm`, `height_mm` (inner implicit) | Alias read → `inner_*`; write accepts cả hai |
| `item_code` auto SKU | Giữ. FGCODE (`fg_code` → `quotation_line_items.code`) đã bỏ khỏi UI, API và DB (`062`, user chốt 2026-12-08) |
| SAL-10…22 single-row trên `quotation_sales_data` | Per-line; không có header chu kỳ (`sales_note`, `printing_description`, `delivery_location`, `desired_delivery_time`, `additional_requirements` xóa ở `049`). Số YCBG = `quotations.quotation_code` (`customer_request_no` riêng đã xóa ở `042`) |
