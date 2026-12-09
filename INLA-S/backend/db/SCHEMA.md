# INLA-S Database Schema (Customer + Quotation + Shared Audit)

**Status:** Authoritative for DB agent migrations. Update this file in Git when the model changes.  
**Scope:** Shared audit platform + customer domain (MVP) + quotation domain (MVP).  
**Sources:** Customer/quotation specs under `document/` (via `repo/document-index.md` and `repo/quotation-schema.md`); Workflow State Machine and SLA docx for enums and task SLA; INLA-S decisions in §1.  
**Do not** re-interpret from scattered docx when implementing migrations — use this file.

---

## 1. Product decisions (override doc OPEN items)

| Topic | Decision |
|-------|----------|
| Tax ID (MST) | **Required** for both business and individual; **UNIQUE** system-wide (`tax_id`). **CHECK** `^\d{10}$` or `^\d{13}$` (`019`, CM-O01 / CUS-04). |
| Customer display code | **`KH-` + 6 zero-padded digits** (e.g. `KH-000128`); unique; generated via DB sequence. |
| Customer / contact lifecycle | **Soft status** only (`active` / `inactive`); no hard delete in app for used data. **`quotations.customer_id` → ON DELETE RESTRICT** (CUS-012). |
| Customer ↔ Sales | **N–N** junction table; no single `sales_owner_id` on customer. |
| SALES create customer | Application **auto-inserts** junction row for creator (not a DB trigger). |
| Authorization | **Not stored in DB** — only **ADMIN** and **SALES** in app; SALES scoped by junction. Ignore multi-role CRUD matrix from doc for schema. |
| Province | **`text` column**; UI **closed list** of 63 province-level units (`frontend/src/lib/vietnamProvinces.ts`, CM-O08). **No DB master table** in MVP; province validity is enforced in the app, not a Postgres ENUM/CHECK. |
| Customer / contact phone | Stored as **`+84` + 8–11 digits** (`019` CHECK). UI normalizes on blur (`phoneVN.ts`, CM-O09 / CUS-05). |
| Company email (CUS-06) | **`customers.email` nullable** (`020`). Contact email still required on **`customer_contacts`**. **Follow-up (not DB):** `backend/customer` — `parseCreateCustomer` / partial update must not require email; map `''` → `NULL`; align `openapi.yaml`. |
| Audit | **Dedicated `audit_events` table**; row changes captured by **DB triggers**; actor from session vars set by DB client (see §5). |
| Audit in Lambda | Sub-modules **must not** insert into `audit_events` from application code except optional `audit.emit_event()` SQL for non-row events. All quotation DML that should audit uses **`runWithRequestContext`**. |
| **VER-002 Envers** | Spec mentions Hibernate Envers. INLA-S uses **Neon Postgres + Lambda**. **No Envers.** Replace with: (1) `audit_events` + `audit.capture_row_change()` on all quotation mutable tables; (2) INSERT-only **`quotation_revisions`** at Submit/Re-submit milestones (VER-006); (3) draft saves → one audit row per row UPDATE (VER-005). |
| **Quotation code (OQ-QUO-01)** | **`QUO-YYMMDD-XXX-NNN`** (`YYMMDD` = calendar date **Asia/Ho_Chi_Minh**; `XXX` = last 3 digits of the sales user id, or `000` when that id has no digit; `NNN` = `001`…`999` for that sales username on that VN day (codes issued before `048` keep two digits `01`…`99` and stay valid)). `next_quotation_code(sales_username, user_id)` upserts `quotation_code_daily` on `(biz_date, sales_username)`; two creates for the same user and day cannot share `NNN`; the 1000th raises. No column DEFAULT — the app passes username and user id on INSERT. The quotation code **is** the BM02 «Số YCBG» (SAL-07); there is no separate request-number column (`customer_request_no` dropped in `042`). This is the **only** format the application uses; **`BG-…`** codes are retired (`042` did not rewrite rows created before it). API does not accept `code`. |
| **revisionId (SYS-11)** | `revision_number` int per quotation + `revision_code` text (e.g. `REV-03`) for UI. |
| **Sales owner (QUO-002/003)** | `sales_owner_username text NOT NULL` — app sets from JWT; client must not set owner. |
| **Line items (QUO-008 / PRICE-FORMAT)** | **`quotation_line_items`** — **landing SKU summary** (`item_name`, `quantity`, inner/outer mm, `layer_count`, `flute_type`, **`033`**/`034`). **`quotation_line_items_sales`** is the only BM02 sales table (read and write, **`041`**). **`quotation_line_execution`** (`unit_price`, `line_remark`, and since `054` `executor_rejected`, `executor_rejection_reason`; since `059` the Sales result `sales_won`, `sales_actual_unit_price`, `sales_lost_reason`). **`quotation_sales_data`** — one set per cycle of legacy cycle-level sales values; no sales header text fields (dropped in `049`). |
| **Per-line QA, R&D (`017`, keys `032`, expand `037`)** | **`quotation_line_items_qa`**, **`quotation_line_items_rnd`** are 1:1 with each line — PK/FK `(quotation_code, line_number)`. Legacy `quotation_line_qa` / `quotation_line_rnd` dropped in `037`. Cycle tables `quotation_qa_data`, `quotation_rnd_data`, and `quotation_director_data` are dropped. |
| **No director / accounting data (`055`)** | DIRECTOR and ACCOUNTING are read-only on quotations. `quotation_line_director`, `quotation_accounting_data`, `director_decision_enum` and the enum values `director_review`, `accounting_review`, `accounting` (attachment section) are dropped, with their tasks, workflow events and audit rows. |
| **Executor rollup** | Application sets `quotations.workflow_status` when the Executor completes consolidation (§6): at least one priced SKU → `approved`; every SKU rejected (`quotation_line_execution.executor_rejected`) → `rejected`. Then the Sales owner closes the quotation (QUO-13, `059`) → `closed`. One status per quotation. No trigger writes status from line rows. |
| **Hard delete quotation** | No quotation hard delete in MVP. |
| **Money (VND)** | **`numeric(18,2)`** for all VND amounts (see §7 migration plan for rationale). |
| **Số lớp / sóng** | Khi báo giá **không** còn `draft` và có giá trị, `layer_count` chỉ **2, 3, 5, 7** (`040`, chỉ áp ngoài nháp từ `043`). Trên dòng hàng, `layer_count` chỉ nằm ở **`quotation_line_items`**. `flute_type` phụ thuộc số lớp: **2 và 3** → `T` \| `E` \| `B` \| `C` \| `A`; **5** → `BT` \| `BE` \| `BC` \| `AB`; **7** → `CTE` \| `CBE` \| `ATE` \| `ABE`. `quotation_sales_data.layer_count` / `flute_type` cùng cặp khi `layer_count` có giá trị (cấp cycle). `paper_structure_1`…`_7` trên **`quotation_line_items_sales`** theo `quotation_line_items.layer_count`. Nháp (`workflow_status = draft`) bỏ qua các rule nghiệp vụ này. |
| **OPEN field types** | `production_lead_time`, `financial_adjustment` → **text**; `box_type` và `material` → **text** đến khi có master data. `flute_type` trên dòng hàng bị đóng bởi rule `040` khi báo giá không còn `draft` (`043`). |
| **Similar quotations (SIM-*)** | Query-time only; no ranking tables in DB. |

---

## 2. ERD

```mermaid
erDiagram
  customers ||--o{ customer_contacts : has
  customers ||--o{ customer_sales_relations : has
  customers ||--o{ quotations : references
  customer_contacts ||--o{ quotations : references
  customers ||--o{ audit_events : "customer_id optional"
  quotations ||--o{ audit_events : "quotation_id optional"

  customers {
    uuid id PK
    text code UK
    customer_type_enum customer_type
    text name
    text tax_id UK
    entity_status_enum status
  }

  customer_contacts {
    uuid id PK
    uuid customer_id FK
    text full_name
    entity_status_enum status
  }

  customer_sales_relations {
    uuid id PK
    uuid customer_id FK
    text sales_username
    relation_status_enum status
  }

  quotations {
    uuid id PK
    text code UK "QUO-YYMMDD-XXX-NNN"
    varchar sales_owner_username
    uuid customer_id FK "draft only"
    uuid contact_id FK "draft only"
    uuid customer_snapshot_id FK "non-draft"
    uuid contact_snapshot_id FK "non-draft"
    workflow_status_enum workflow_status
    business_outcome_enum business_outcome
    uuid current_cycle_id FK "nullable"
  }

  quotation_customer_snapshot {
    uuid id PK
    uuid source_customer_id "no FK"
  }

  quotation_contact_snapshot {
    uuid id PK
    uuid source_contact_id "no FK"
  }

  quotations_snapshot {
    uuid quotation_id PK
    numeric version PK
  }

  workflow_cycles {
    uuid id PK
    uuid quotation_id FK
    integer cycle_number
    cycle_type_enum cycle_type
  }

  audit_events {
    bigserial id PK
    timestamptz occurred_at
    uuid customer_id "nullable"
    uuid quotation_id "nullable"
    text action
    jsonb old_data
    jsonb new_data
  }

  quotations ||--o{ workflow_cycles : has
  quotations ||--o{ quotations_snapshot : header_history
  quotations ||--o| quotation_customer_snapshot : customer_snapshot
  quotations ||--o| quotation_contact_snapshot : contact_snapshot
  workflow_cycles ||--|| quotation_sales_data : sales
  workflow_cycles ||--o{ quotation_line_items : lines
  quotation_line_items ||--|| quotation_line_items_sales : sales
  quotation_line_items ||--|| quotation_line_execution : execution
  quotation_line_items ||--|| quotation_line_items_qa : qa
  quotation_line_items ||--|| quotation_line_items_rnd : rnd
  quotation_line_items ||--o{ quotation_line_items_rnd_print_plates : print_plates
  workflow_cycles ||--o{ quotation_cycle_attachments : files_used
  workflow_cycles ||--|| quotation_executor_consolidation : consolidation
  workflow_cycles ||--o{ quotation_tasks : sla
  quotations ||--o{ quotation_attachments : files
  quotations ||--o{ quotation_revisions : milestones
  quotations ||--o{ quotation_workflow_events : timeline
```

**Denormalize `quotation_code`** on every quotation child table (including `workflow_cycles`) so audit triggers avoid hot-path joins.

---

## 3. Enums

Create Postgres enums (names fixed until renamed in a later migration):

### Customer (migration `003`)

| Enum | Values |
|------|--------|
| `customer_type_enum` | `business`, `individual` |
| `entity_status_enum` | `active`, `inactive` |
| `relation_status_enum` | `active`, `inactive` |

### Quotation (migration `007`)

| Enum | Values | Source |
|------|--------|--------|
| `workflow_status_enum` | `draft`, `cancelled`, **`qa_rnd_review`**, `executor_consolidation`, `approved`, `rejected`, `closed` (`058`, terminal: Sales closed the result) (`executor_intake` dropped in `031`; `accounting_review`, `director_review` dropped in `055`) | **Workflow State Machine §4** — single gate while QA and R&D run in parallel (not separate `qa_review` / `rnd_review` workflow statuses). |
| `business_outcome_enum` | `not_updated`, `sent_to_customer`, `won`, `lost` | SYS-04. `sent_to_customer` is kept in the enum but forbidden by CHECK `quotations_business_outcome_no_sent_chk` (`059`). Set only when Sales closes an approved quotation: `won` if at least one SKU is won, else `lost`. A closed rejected quotation keeps `not_updated`. |
| `cycle_type_enum` | `new`, `re_submit` | SYS-05 |
| `task_type_enum` | `qa_review` (legacy, no rows since `051`), **`qa_rnd_review`**, `executor_consolidation`, `sales_closing` (`058`), `sales_draft` (`061`) (`accounting_review`, `director_review` dropped in `055`) | SLA / permission matrix — **one shared task** `qa_rnd_review` for QA and R&D under status `qa_rnd_review` (`051`: `rnd_review` renamed, `qa_review` rows removed). `executor_intake` dropped in `031`. |
| `task_status_enum` | `pending`, `in_progress`, `completed` | State machine §5 |
| `dimension_type_enum` | `inner`, `outer` | SAL-14 |
| `sla_alert_state_enum` | `normal`, `warning`, `overdue` | SLA spec §10.1 |
| `attachment_section_enum` | `sales`, `qa`, `rnd`, `executor_consolidation` (`accounting` dropped in `055`, `executor_intake` dropped in `060` with its rows). App writes and lists only `sales`, `rnd` and `executor_consolidation` (EXECUTOR, max 3 per line) ([spec-delta](../../document/spec-deltas/2026-12-08-attachment-sections.md)); `qa` stays for legacy rows | ATT-08/09 |
| `workflow_action_type_enum` | `submit`, `cancel`, `task_start`, `task_complete`, `approve`, `reject`, `outcome_update`, `resubmit_open`, `clone`, `close` (`058`) | HIS-06. `outcome_update` is no longer written (the business-outcome PATCH was removed in `059`); `close` = Sales closes the quotation. |
| `ink_coverage_band_enum` | `le_30`, `le_50`, `le_70`, `le_100` | BM02 LIN-24 (`022`) |

Use `snake_case` labels in Postgres; map to camelCase in API.

---

## 4. Tables (columns & constraints)

### 4.1 `customers` (living row)

Current master row only (`029`). Full customer history at a point in time is **`customers_snapshot`** + **`customers_snapshot_contacts`**. Per-contact line history stays on **`customer_contacts_snapshot`** (§4.2.1). Spec: `document/spec-deltas/2026-11-15-customer-history.md`.

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK; **no DEFAULT** | DB assigns on INSERT (trigger). Immutable after create. |
| `code` | `text` | NOT NULL, UNIQUE; **no DEFAULT** | `next_customer_code()` on INSERT only. Immutable. |
| `customer_type` | `customer_type_enum` | NOT NULL | CUS-01 |
| `name` | `varchar(256)` | NOT NULL | CUS-02 |
| `short_name` | `varchar(256)` | NULL | CUS-03; `''` → `NULL` |
| `tax_id` | `text` | NOT NULL, UNIQUE | CUS-04; CHECK 10/13 digits (`019`) |
| `phone` | `varchar(16)` | NULL | CUS-05; **1–16 digits** or NULL (no `+84`). `''` → `NULL`. |
| `email` | `varchar(256)` | NULL | CUS-06 optional; `''` → `NULL` |
| `address_line` | `varchar(4000)` | NULL | CUS-07; `''` → `NULL` |
| `province` | `varchar(256)` | NOT NULL | CUS-08; UI closed list — not validated in DB |
| `website` | `varchar(256)` | NULL | CUS-09; `''` → `NULL` |
| `notes` | `varchar(4000)` | NULL | CUS-10; `''` → `NULL` |
| `status` | `smallint` | NOT NULL default `1` | CUS-11; `0` inactive, `1` active |
| `created_at` | `timestamptz` | NOT NULL; **no DEFAULT** | Set on INSERT (trigger). Immutable. |
| `created_by` | `varchar(256)` | NULL | App on INSERT only. Immutable. Not set by DB triggers. |

**Removed (`029`):** `updated_at`, `updated_by`, `customers_touch_updated_at`, `customers_phone_mvp_chk`, `entity_status_enum` on `status`.

**Indexes:** UNIQUE `code`, `tax_id`; `(status, created_at DESC)` list; `(phone)` (`019`) for equality/prefix — not `ILIKE` (§8).

**Triggers:** assign `id`, `code`, `created_at` on INSERT; immutability guards; normalize empty strings; **deferred** `customers_snapshot_capture` after customer/contact milestones (see §4.1.1).

**App (quotation submit, optional):** `SELECT public.customers_snapshot_capture($customer_id)` — same compare/append as deferred path; does not mutate living rows.

#### 4.1.1 `customers_snapshot` + `customers_snapshot_contacts`

Append-only customer versions. **No** `audit.capture_row_change`. Each version is self-contained: one header row + zero or more contact copy rows.

**`customers_snapshot`:** PK `(customer_id, version)`. Columns mirror living customer business fields at capture, plus `snapshot_at`, `snapshot_by`, and denormalized `created_at` / `created_by` from the living row. **Compare-for-append** uses: `code`, `customer_type`, `name`, `short_name`, `tax_id`, `phone`, `email`, `address_line`, `province`, `website`, `notes`, `status` — plus the multiset of contacts below (excludes `created_at`, `created_by`, `snapshot_*`).

**`customers_snapshot_contacts`:** PK `(customer_id, customer_version, contact_id)`. FK `(customer_id, customer_version)` → `customers_snapshot` ON DELETE CASCADE. **No** FK to `customer_contacts`. Copy fields: `full_name`, `job_title`, `department`, `email`, `phone`, `notes`, `is_primary`, `status`, `created_at`, `created_by`. Included in multiset compare with living `customer_contacts` for that `customer_id`.

**`customers_snapshot_capture(customer_id)`:** `FOR UPDATE` on customer; if living ≠ latest version (customer + contacts), INSERT snapshot `max(version)+1` with `snapshot_by` from `audit.actor_username`, then INSERT contact copies.

**Deferred triggers (commit time):** `customers` AFTER INSERT; AFTER UPDATE OF business columns; `customer_contacts` AFTER INSERT, DELETE, UPDATE OF `customer_id` only (content-only contact edits do not version the customer).

---

### 4.2 `customer_contacts` (living row)

One row per contact person — **current** state only (`026`). History is in **`customer_contacts_snapshot`**. Spec: `document/spec-deltas/2026-11-15-customer-contact-history.md`.

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK; **no DEFAULT** | DB assigns on INSERT (trigger). Client must not send `id`. Immutable after create. |
| `customer_id` | `uuid` | NOT NULL, FK → `customers(id)` ON DELETE RESTRICT | CON-09; may UPDATE to another customer (app rules on primary clash). |
| `full_name` | `varchar(256)` | NOT NULL | CON-01 |
| `job_title` | `varchar(256)` | NULL | CON-02; `''` → `NULL` in trigger; whitespace-only kept |
| `department` | `varchar(256)` | NULL | CON-03; same empty-string rule |
| `email` | `text` | NULL | CON-04 optional; no format CHECK; `''` → `NULL` |
| `phone` | `varchar(16)` | NOT NULL | CON-05; **1–16 digits** `^[0-9]{1,16}$` (not `+84`; **customers.phone** unchanged). |
| `notes` | `text` | NULL | CON-06; `''` → `NULL` |
| `is_primary` | `boolean` | NOT NULL default `false` | CON-07; **at most one** `is_primary = true` per `customer_id` — partial unique `customer_contacts_one_primary_per_customer_uniq`. Valid only when `status = 1`. |
| `status` | `smallint` | NOT NULL | CON-08; `0` = inactive, `1` = active (API `0`/`1`). `status = 0` forces `is_primary = false`. |
| `created_at` | `timestamptz` | NOT NULL; **no DEFAULT** | Set once on INSERT (trigger). Client must not send on write. Immutable. |
| `created_by` | `varchar(256)` | NULL | App sets on INSERT only (`028`). Immutable on UPDATE (trigger). **Not** set by DB triggers. Copied into each snapshot row with the contact’s `created_at`. |

**Removed (`026`):** `updated_at`, `touch_updated_at`, `entity_status_enum` on `status`, `customer_contacts_phone_mvp_chk`.

**Triggers:** assign `id` / `created_at` on INSERT; guard immutability of `id`, `created_at`, `created_by` on UPDATE; normalize empty strings; enforce primary/status; **BEFORE UPDATE** snapshot from `OLD` when latest differs; **AFTER INSERT** snapshot `version = 1`.

**App at quotation submit:** `SELECT public.customer_contact_snapshot_capture($contact_id)` — compare + append if needed; does not UPDATE the living row; does not read `quotations`.

#### 4.2.1 `customer_contacts_snapshot` (history)

Append-only versions per contact. **No** `audit.capture_row_change`.

| Column | Type | Notes |
|--------|------|-------|
| `contact_id` | `uuid` | PK part; FK → `customer_contacts(id)` ON DELETE CASCADE |
| `version` | `numeric(16,0)` | PK part; per-contact `max + 1` |
| `customer_id`, `full_name`, `job_title`, `department`, `email`, `phone`, `notes`, `is_primary`, `status`, `created_at`, `created_by` | same semantics as living row at capture time | Copied on each snapshot INSERT; **compare-for-append** uses only the nine business columns (`customer_id` … `status`) — **excludes** `created_at`, `created_by`, `snapshot_by` |
| `snapshot_at` | `timestamptz` | NOT NULL default `now()` when row inserted |
| `snapshot_by` | `text` | NULL | Who triggered the snapshot write: `NULLIF(current_setting('audit.actor_username', true), '')` in `insert_version`. Not compared when appending. Pre-`027` rows NULL. |

**Indexes:** `(customer_id)`; `(contact_id, version DESC)`.

---

### 4.3 `customer_sales_relations`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `customer_id` | `uuid` | NOT NULL, FK → `customers(id)` ON DELETE RESTRICT | |
| `sales_username` | `text` | NOT NULL | Lowercase email/username |
| `status` | `relation_status_enum` | NOT NULL, default `active` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `created_by` | `text` | NULL | |
| `ended_at` | `timestamptz` | NULL | When status → inactive |
| `ended_by` | `text` | NULL | |

**Constraints:** partial unique index `(customer_id, sales_username) WHERE status = 'active'`.

**Indexes:** `(sales_username)` WHERE `status = 'active'`.

---

### 4.4 `audit_events` (shared platform)

Append-only audit log for all sub-modules.

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `bigserial` | PK | |
| `occurred_at` | `timestamptz` | NOT NULL, default `now()` | |
| `actor_username` | `text` | NULL | From `current_setting('audit.actor_username', true)` |
| `actor_role` | `text` | NULL | From `audit.actor_role` |
| `request_id` | `text` | NULL | From `audit.request_id` |
| `schema_name` | `text` | NOT NULL | usually `public` |
| `table_name` | `text` | NOT NULL | |
| `operation` | `text` | NOT NULL | INSERT, UPDATE, DELETE |
| `entity_id` | `text` | NOT NULL | PK cast to text |
| `customer_id` | `uuid` | NULL | Denormalize for customer-scoped history; no FK yet. |
| `quotation_code` | `text` | NULL | **Added in migration `013`** as `quotation_id uuid`; **`032`** renames to `quotation_code text`; denormalize for quotation-scoped history; no FK. |
| `action` | `text` | NOT NULL | Semantic; see §5.3 |
| `old_data` | `jsonb` | NULL | NULL on INSERT |
| `new_data` | `jsonb` | NULL | NULL on DELETE |

**Indexes:**

- `(customer_id, occurred_at DESC)` WHERE `customer_id IS NOT NULL`
- `(quotation_code, occurred_at DESC)` WHERE `quotation_code IS NOT NULL` (**`013`** / **`032`**)
- `(table_name, entity_id, occurred_at DESC)`

**Retention:** no purge yet.

---

### 4.5 `quotations` (living header)

Current quotation header only (`030`). Append-only header history is **`quotations_snapshot`** (§4.5.4). Customer/contact point-in-time copies for submitted quotations are **`quotation_customer_snapshot`** / **`quotation_contact_snapshot`** (not `customers_snapshot` / `customer_contacts_snapshot`). Spec: `document/spec-deltas/2026-11-16-quotation-header.md`.

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `quotation_code` | `text` | PK | App sets `next_quotation_code(sales_username, user_id)` → `QUO-YYMMDD-XXX-NNN` (`042`). No DEFAULT. `BG-…` codes are retired; `042` did not rewrite older rows. Renamed from `code` in **`032`**. |
| `sales_owner_username` | `varchar(256)` | NOT NULL | Lowercase CHECK; app from JWT. |
| `customer_id` | `uuid` | NULL, FK → `customers(id)` ON DELETE RESTRICT | **Draft only** (see pair CHECK). |
| `contact_id` | `uuid` | NULL, FK → `customer_contacts(id)` ON DELETE RESTRICT | **Draft only**; required when `workflow_status = draft`. |
| `customer_snapshot_id` | `uuid` | NULL, FK → `quotation_customer_snapshot(id)` ON DELETE RESTRICT | **Non-draft only**. |
| `contact_snapshot_id` | `uuid` | NULL, FK → `quotation_contact_snapshot(id)` ON DELETE RESTRICT | **Non-draft only**. |
| `cloned_from_snapshot_id` | `uuid` | NULL, FK → `quotation_source_snapshot(id)` ON DELETE RESTRICT | Clone target references the source header snapshot. |
| `workflow_status` | `workflow_status_enum` | NOT NULL, default `draft` | |
| `business_outcome` | `business_outcome_enum` | NOT NULL, default `not_updated` | |
| `current_cycle_id` | `uuid` | NULL, FK → `workflow_cycles(id)` ON DELETE RESTRICT | `009` |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | Immutable after create. |
| `created_by` | `varchar(256)` | NULL | App on create. |
| `cancelled_at` | `timestamptz` | NULL | Set when `workflow_status = cancelled`. |
| `cancelled_by` | `varchar(256)` | NULL | Username when cancelled. |
| `customer_code` | `text` | NULL | **`033`** — denormalized display; draft from `customers.code`, non-draft from `quotation_customer_snapshot.code`. Sync on write (quotation module). |
| `customer_name` | `text` | NULL | **`033`** — living `customers.name` or `quotation_customer_snapshot.name`. |
| `contact_full_name` | `text` | NULL | **`033`** — living `customer_contacts.full_name` or `quotation_contact_snapshot.full_name`. |
| `client_request_id` | `uuid` | NULL, partial UNIQUE | **`047`** — UUID the client sends on `POST /quotations`. A repeat POST with the same UUID returns the existing draft instead of creating another. Not in the snapshot compare set. |

**Removed (`030`):** `version`, `updated_at`, `updated_by`, `cloned_from_quotation_id`, `quotations_touch_updated_at`.

**Pair CHECK:** `draft` → live `customer_id` + `contact_id` set, both snapshot FKs NULL. Any other status → live IDs NULL, both snapshot FKs set. Never both pairs populated. **`cancelled`** → `cancelled_at` and non-empty `cancelled_by` set; other statuses → both NULL.

**Indexes:** PK `quotation_code`; `(sales_owner_username, created_at DESC)`; `(customer_id, created_at DESC)` (draft list scope); `(workflow_status)`; `quotations_client_request_id_key` UNIQUE `(client_request_id)` WHERE NOT NULL (`047`).

**Code generation:** `quotation_code_daily (biz_date, sales_username)` + `next_quotation_code(sales_username, user_id)` (`042`, widened to 3 digits by `048`). `quotation_code_seq` from `008` is unused for new codes but retained.

**Audit:** `quotations_audit_row_change` (`013`) — row JSON only; no `updated_at`.

#### 4.5.1 `quotation_customer_snapshot`

Immutable copy of customer master at capture (submit, migration backfill, etc.). **No** FK to `customers`. **No** audit trigger.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `uuid` | PK |
| `source_customer_id` | `uuid` | NULL allowed; re-submit lookup only |
| `code`, `customer_type`, `name`, `short_name`, `tax_id`, `phone`, `email`, `address_line`, `province`, `website`, `notes`, `status`, `created_at`, `created_by` | Same limits as living `customers` | Copied at capture |
| `captured_at` | `timestamptz` | default `now()` |
| `captured_by` | `varchar(256)` | NULL | Session username |

#### 4.5.2 `quotation_contact_snapshot`

Immutable contact copy at capture. **No** FK to `customer_contacts`. **No** audit.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `uuid` | PK |
| `source_contact_id`, `source_customer_id` | `uuid` | NULL; re-submit lookup |
| `full_name`, `job_title`, `department`, `email`, `phone`, `notes`, `is_primary`, `status`, `created_at`, `created_by` | Same as living `customer_contacts` | Copied at capture |
| `captured_at`, `captured_by` | | As §4.5.1 |

#### 4.5.3 `quotation_source_snapshot`

Header of clone source at clone time. **No** FK to `quotations` (source quotation may be deleted). **No** audit.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `uuid` | PK |
| `source_quotation_id` | `uuid` | NULL |
| `source_code` | `text` | NOT NULL |
| `sales_owner_username` | `varchar(256)` | NOT NULL |
| `workflow_status`, `business_outcome` | enums | NOT NULL |
| `customer_id`, `contact_id`, `customer_snapshot_id`, `contact_snapshot_id` | `uuid` | NULL; copied values only |
| `captured_at`, `captured_by` | | |

#### 4.5.4 `quotations_snapshot` (header history)

Append-only versions per quotation. **No** audit. PK `(quotation_code, version)` (**`032`**). FK `quotation_code` → `quotations(quotation_code)` ON DELETE CASCADE. `version` = `max + 1` per quotation (app); version 1 at create. Compare-for-append columns: `code`, `sales_owner_username`, `customer_id`, `contact_id`, `customer_snapshot_id`, `contact_snapshot_id`, `cloned_from_snapshot_id`, `workflow_status`, `business_outcome`, `current_cycle_id`, `cancelled_at`, `cancelled_by` (NULL = NULL). Excludes `created_at`, `created_by`, `snapshot_at`, `snapshot_by`.

| Column | Type | Notes |
|--------|------|-------|
| `quotation_code` | `text` | PK part |
| `version` | `numeric(16,0)` | PK part |
| Header copies | | Same semantics as living row at write time (UUID refs not FKs) |
| `snapshot_at` | `timestamptz` | NOT NULL default `now()` |
| `snapshot_by` | `varchar(256)` | NULL |

**Index:** `(quotation_code, version DESC)`.

---

### 4.6 `workflow_cycles`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `quotation_code` | `text` | NOT NULL, FK → `quotations(quotation_code)` ON DELETE RESTRICT |
| `cycle_number` | `integer` | NOT NULL, UNIQUE `(quotation_code, cycle_number)` |
| `cycle_type` | `cycle_type_enum` | NOT NULL |
| `resubmit_reason` | `text` | NULL — required in app when `re_submit` (SAL-04, RES-005) |
| `submitted_at` | `timestamptz` | NULL |
| `submitted_by` | `text` | NULL |
| `ended_at` | `timestamptz` | NULL |
| `created_at` | `timestamptz` | NOT NULL, default `now()` |

First submit creates cycle type `new`. Re-submit creates new cycle type `re_submit` in `draft` until submit.

Re-submit (user decision 2026-12-09, only from `rejected`): `POST …/resubmit/prepare` inserts the `re_submit` cycle with `resubmit_reason` already set, sets `ended_at` on the cycle that ended, completes its `sales_closing` task, and copies the SKU results into `quotation_cycle_line_results` (§4.18). A `re_submit` draft cannot be hard deleted (the app answers 409); the Sales owner cancels it instead (`cancelled`).

---

### 4.7 (removed) `quotation_customer_snapshots`

Dropped by **`050`**: the app never wrote it, so `customerSnapshot` read from it was always null. The customer/contact copy taken at submit is `quotation_customer_snapshot` + `quotation_contact_snapshot` (§4.5.1–4.5.2), referenced by `quotations.customer_snapshot_id` / `contact_snapshot_id`; the API `customerSnapshot` reads those rows.

---

### 4.8 `quotation_sales_data`

One row per `workflow_cycle_id` (PK/FK on `workflow_cycle_id`). SKU identity is on **`quotation_line_items`** plus **`quotation_line_items_sales`** (§4.13.2). This table keeps **one set per cycle** of material, print counts, load, and dimension type. There is no sales header text: `049` dropped `sales_note`, `printing_description`, `delivery_location`, `desired_delivery_time` and `additional_requirements` because the customer removed the BM02 header from the software (notes and delivery place are per line on `quotation_line_items_sales`). Columns from `010` that duplicate the SKU (`box_type`, `length_mm`, `width_mm`, `height_mm`, `flute_type`, `quantity_pieces`, `layer_count`) remain stored on the cycle row. When the quotation is not `draft` and `quotation_sales_data.layer_count` is set, **`040`/`043`** requires the same closed set and flute pair as the line header (`T`/`E`/`B`/`C`/`A` for 2–3, `BT`/`BE`/`BC`/`AB` for 5, `CTE`/`CBE`/`ATE`/`ABE` for 7). Draft rows skip this rule.

| Column | Type | Notes |
|--------|------|-------|
| `quotation_code` | `text` | denormalized |
| `dimension_type` | `dimension_type_enum` | SAL-14; one value per cycle |
| `material` | `text` | one value per cycle |
| `product_load_kg` | `numeric(18,2)` | load; one value per cycle |
| `print_color_count`, `print_side_count` | `integer` | printing; one set per cycle |
| `updated_at` | `timestamptz` | |

---

### 4.9–4.12 Cycle role payload (one row per cycle)

Each table: PK/FK `workflow_cycle_id`, denormalized `quotation_code`, **business fields only**. Task progress and SLA live **only** on `quotation_tasks` (§4.14) — no mirror columns on role tables. QA, R&D and Executor SKU decisions are **per line** (§4.13.2.5, §4.13.3–4.13.4), not on these tables.

| Table | Key fields |
|-------|------------|
| `quotation_executor_consolidation` | `delivery_terms`, `consolidation_note`, and since `046` `payment_terms`, `vat_rate` default 10 (app: 0–100). EXECUTOR enters all of them. `final_quotation_value` was **dropped in `054`**: a quotation only has a unit price per SKU (`quotation_line_execution.unit_price`). **Removed** `unit_price_per_piece` (EXC-01 → line `unit_price`) and `production_lead_time` (EXC-04). R&D costs are read from **`quotation_line_items_rnd`**. |

**API camelCase (Backend):** line fields `lineNumber`, `itemCode`, `itemName`, `fluteType`, `lengthMm`, `widthMm`, `heightMm`, `quantity`, `unitPrice`, `lineRemark`; QA `runBurstStandard`, `runCompressionStandard`, `runWeightLimitStandard`, `runEdgeCrushStandard`, `runSlipAngleStandard`, `runMoistureResistance`, `runMoistureResistanceTc`, `runQaNote`, `runPaperStructures` (§4.13.2.0.1, `052`); R&D `printingPlateCost`, `dieCost`, `productionPlan`, `rndNote`.

### 4.13.1 ~~`quotation_development_minutes`~~ (dropped in `053`)

Biên bản phát triển (BM03) is not stored: BM03 is only a customer reference document and the software keeps no meeting content. All R&D form data is per SKU on **`quotation_line_items_rnd`** and **`quotation_line_items_rnd_print_plates`**.

### 4.13.2 `quotation_line_items` (line header — after `025`, keys in `032`, summary `033`)

Many rows per **quotation** (not per cycle). Submit requires ≥ 1 line (app). Ordering: `line_number` ≥ 1. PK **`(quotation_code, line_number)`**; FK `quotation_code` → `quotations(quotation_code)` ON DELETE RESTRICT.

**Landing vs detail (`033`, sales write `041`):** Collapsed SKU row reads **summary columns on this table**. Expanded BM02 Sales reads and writes **`quotation_line_items_sales`** (§4.13.2.0) only. Field map: `document/annex/BM02-field-map.md`.

| Column | Type | Notes |
|--------|------|-------|
| `quotation_code` | `text` | PK part; FK → `quotations` |
| `line_number` | `int` | PK part; LIN-00 ordering; CHECK ≥ 1 |
| `item_name` | `text` | NULL on draft. Required (non-blank) when the quotation is not `draft` (`043`). API `salesData.productSpec.itemName` |
| `quantity` | `int` | NULL on draft. Required and > 0 when the quotation is not `draft` (`043`) |
| `quantity_unit` | `text` | Default `'/đơn hàng'` — **`036`**. NULL on draft. When the quotation is not `draft`: `'/đơn hàng'` \| `'/tuần'` \| `'/tháng'` \| `'/quý'` (`043`) |
| `production_volume` | `int` | NULL — **`036`**. When the quotation is not `draft`: > 0 when set; paired with `production_volume_unit` |
| `production_volume_unit` | `text` | NULL. When the quotation is not `draft`: `'/đơn hàng'` \| `'/tháng'` \| `'/quý'` \| `'/năm'` when set; both NULL or both set |
| `inner_length_mm`, `inner_width_mm`, `inner_height_mm` | `numeric(18,2)` | When the quotation is not `draft`: > 0 when set |
| `outer_length_mm`, `outer_width_mm`, `outer_height_mm` | `numeric(18,2)` | When the quotation is not `draft`: > 0 when set |
| `layer_count` | `int` | Only line-level `layer_count`. When the quotation is not `draft`: NULL or **2, 3, 5, 7** (`040`, `043`) |
| `flute_type` | `text` | NULL on draft. Required when the quotation is not `draft`. When `layer_count` is set: 2/3 → `T`,`E`,`B`,`C`,`A`; 5 → `BT`,`BE`,`BC`,`AB`; 7 → `CTE`,`CBE`,`ATE`,`ABE`. API `salesData.productSpec.fluteType` |
| `created_at`, `updated_at` | `timestamptz` | `touch_updated_at` on UPDATE |

**Not stored** after `041` (not copied onto this table or `quotation_line_items_sales`): `item_code`, `sap_code`, legacy `length_mm` / `width_mm` / `height_mm`, `paper_structure_note`, `burst_without_driver_note`. Execution, QA, and R&D stay on their own tables.

Index: `quotation_line_items_quotation_code_idx`.

**API aggregate (quotation module):** `lineItems[]` with `salesData.{productSpec,technicalSpec,manufacturalSpec,packageSpec}`, `executionData` (`unitPrice`, `lineRemark`), plus existing `qaData`, `rndData`, `approvalData`. Landing GET may expose summary fields from line header columns only.

**Compat view:** `quotation_line_items_flat_v` dropped in **`032`** (reintroduce in app when needed).

### 4.13.2.0 `quotation_line_items_sales` — BM02 Sales table (`035`, paper layers `039`, sole sales table `041`)

One row per line. PK/FK **`(quotation_code, line_number)`** → `quotation_line_items` ON DELETE RESTRICT. This is the only sales table: the app reads and writes BM02 sales fields here. **Collapsed landing** still reads **`quotation_line_items`** only.

| Column | Type | Notes |
|--------|------|-------|
| `quotation_code`, `line_number` | `text`, `int` | PK/FK |
| `box_category`, `box_style` | `text` | BM02 product |
| `paper_structure_1` … `paper_structure_7` | `text` | nullable. When the quotation is not `draft` and `quotation_line_items.layer_count = N` (**2, 3, 5, or 7**), `_1`…`_N` are non-blank and `_N+1`…`_7` are null. Columns 4 and 6 are ply slots inside a 5- or 7-layer wall, not a 4- or 6-layer product. `layer_count` NULL ⇒ all seven null. Blank counts as null. Draft skips this rule (`043`). |
| `burst_with_driver_note`, `compression_strength_note` | `text` | technical. Numeric format checked only when the quotation is not `draft` (`043`; CHECK from `025` dropped) |
| `product_weight_g` | `int` | > 0 when set — only when the quotation is not `draft` (`043`) |
| `print_color_count`, `ink_coverage_band` | `int`, enum | manufactural. Count 0–7 only when not `draft` (`043`); the enum type always applies |
| `moisture_resistance`, `moisture_resistance_tc` | `text`, `numeric(18,2)` | literals + TC rule only when not `draft` (`043`; CHECKs from `023` dropped) |
| `lamination_kind`, `lamination_spec`, `outer_coating` | `text` | manufactural |
| `outer_coating_spec` | `text` | NULL — UI `outerCoatingTc` |
| `units_per_bundle`, `bundles_per_pallet` | `int` | package |
| `pallet_stack_strapped`, `pallet_stack_unstrapped`, `pallet_column_strap` | `boolean` | NOT NULL default `false` |
| `shrink_wrap`, `no_shrink_wrap` | `boolean` | NOT NULL default `false` |
| `delivery_location`, `sales_line_note` | `text` | BM02 product |
| `created_at`, `updated_at` | `timestamptz` | `touch_updated_at` |

Index `(quotation_code)`. Audit: `quotation.line_items_sales.created` / `.updated` / `.deleted`; `entity_id` = `quotation_code:line_number`.

**Write path:** UPSERT this row. When the quotation is not `draft`, `paper_structure_1`…`paper_structure_7` must match `quotation_line_items.layer_count` (`assert_quotation_submitted_rules`, `043`).

### 4.13.2.5 `quotation_line_execution` → API `executionData`

One row per line. PK/FK **`(quotation_code, line_number)`** → `quotation_line_items` ON DELETE RESTRICT.

| DB column | API path | Notes |
|-----------|----------|-------|
| `unit_price` | `unitPrice` | EXECUTOR; NULL until consolidation. Must be > 0 at consolidation complete unless the SKU is rejected (app) |
| `line_remark` | `lineRemark` | optional |
| `executor_rejected` | `rejected` | `boolean NOT NULL DEFAULT false` (`054`). EXECUTOR rejects the SKU (QUO-08). At complete: rejected → `unit_price` NULL and reason required (app) |
| `executor_rejection_reason` | `rejectionReason` | `text` (`054`), ≤ 4000 chars (app). Required at complete when `executor_rejected` |
| `sales_won` | landing `closingData.won` | `boolean` NULL (`059`). Sales result at close (QUO-13): `true` won, `false` lost, NULL not closed or SKU rejected by EXECUTOR |
| `sales_actual_unit_price` | landing `closingData.actualUnitPrice` | `numeric(18,2)` NULL (`059`). Actual selling price, > 0 and ≥ the line's `unit_price` (app), only when `sales_won = true` |
| `sales_lost_reason` | landing `closingData.lostReason` | `text` NULL (`059`), ≤ 4000 chars (app). Required non-blank when `sales_won = false` |

CHECK `quotation_line_execution_sales_result_chk` (`059`): all three `sales_*` NULL; or won with price > 0 and no reason; or lost with a non-blank reason and no price. Resubmit clears them with the other execution values.

Index `(quotation_code)`. `touch_updated_at`.

Creating a line in draft inserts the line header, one `quotation_line_items_sales` row, one `quotation_line_execution` row, one empty `quotation_line_items_qa`, one empty `quotation_line_items_rnd`, and seven `quotation_line_items_rnd_print_plates` in the same transaction (§6). Deleting a draft line deletes all children before the header (`ON DELETE RESTRICT`).

### 4.13.2.0.1 `quotation_line_items_qa` — BM02 QA expand read model (`037`)

One row per line. PK/FK **`(quotation_code, line_number)`** → `quotation_line_items` ON DELETE RESTRICT. Replaces **`quotation_line_qa`** (dropped in `037`). **Expanded QA tab** lazy-loads this table instead of the dropped legacy name.

One row per SKU. Replaces `quotation_qa_data` (scalars and `qa_line_data`).

| Column | Type | Notes |
|--------|------|-------|
| `quotation_code`, `line_number` | `text`, `int` | PK/FK |
| `run_burst_standard`, `run_compression_standard` | `text` | Bục, Nén — required on every QA save (app, QUO-06) |
| `run_weight_limit_standard`, `run_edge_crush_standard`, `run_slip_angle_standard` | `text` | Trọng lượng, Nén cạnh, Góc trượt (độ) — nullable |
| `run_moisture_resistance` | `text` | Chống thấm (`052`). Same 4 values as `quotation_line_items_sales.moisture_resistance`; required on QA save. **No DB CHECK** — app validates |
| `run_moisture_resistance_tc` | `numeric(18,2)` | TC chống thấm (`052`). > 0 unless «Không chống thấm», then NULL — app validates |
| `run_qa_note` | `text` | Ghi chú — nullable |
| `run_paper_structures` | `jsonb` | nullable — `QaRunPaperStructure[]`: each `{ "paperTypes": string[7], "basisWeights": string[7] }` (`021`). Only source of QA paper structures since `052`. App rule on save: 1–5 sets; layers 1..N (`quotation_line_items.layer_count`) non-empty type and weight, N+1..7 empty |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL default `now()`; `touch_updated_at` on UPDATE |

Index: `quotation_line_items_qa_quotation_code_idx` on `(quotation_code)`. Audit: `quotation.line_items_qa.created` / `.updated` / `.deleted`.

`052` dropped the sample/KCG/quality columns (`quality_assessment_result`, `quality_requirements`, `qa_note`, `burst_standard`, `compression_standard`, `weight_limit_standard`, `kcg_standard`, `kcg_qa_sx_proposal_1`…`3`, `edge_crush_standard`, `slip_angle_standard`, `waterproof_standard`, the 14 flat `face_…`/`bottom_…` paper columns), `run_quality_assessment_result`, `run_kcg_standard`, `run_waterproof_standard`, `run_kcg_qa_sx_proposal_1` and the 14 `run_face_…`…`run_bottom_…` paper columns. Old revision snapshots keep their old keys.

### 4.13.2.0.2 `quotation_line_items_rnd` — BM02 R&D expand read model (`037`, pallet `038`)

Same keys and timestamps as §4.13.2.0.1. Replaces **`quotation_line_rnd`** (dropped in `037`). Replaces `quotation_rnd_data` (scalars and `rnd_line_data`). `expected_plate_order_date` / `expected_die_order_date` stay removed (RND-03/04). Every R&D form field is stored here per SKU (technical inputs, costs, pallet); print plates P1–P7 on §4.13.2.0.3. Written only by `PUT /quotations/{code}/rnd` (QUO-07).

| Column | Type | Notes |
|--------|------|-------|
| `printing_plate_cost`, `die_cost` | `numeric(18,2)` | NOT NULL default `0` |
| `production_plan`, `rnd_note` | `text` | nullable |
| `layout_code`, `die_code`, `layout_quote_code`, `die_quote_code` | `text` | nullable — Mã layout / khuôn / báo giá |
| `flute_kind`, `creasing`, `sheet_size`, `flute_other` | `text` | nullable — sóng / cán lằn / tấm |
| `print_other_notes` | `text` | nullable — Khác (In ấn) |
| `finish_glue`, `finish_staple`, `finish_die_cut`, `film_lamination` | `text` | nullable — hoàn thiện |
| `bundling_method`, `pallet_notes` | `text` | nullable — ghi chú pallet (text); không thay quy cách số (`038`) |
| `pallet_cartons_per_layer` | `int` | nullable; when the quotation is not `draft`, 10–16 if set — API `palletCartonsPerLayer`; UI **Số thùng/lớp** |
| `pallet_layers` | `int` | nullable; when the quotation is not `draft`, 4–7 if set — API `palletLayers`; UI **Số lớp** |
| `pallet_wrap_rounds` | `int` | default `0`; NULL on draft; when the quotation is not `draft`, 0–10 — API `palletWrapRounds`; UI **Số vòng màng phim** |

**Pallet preview (app only):** UI chọn `(pallet_cartons_per_layer, pallet_layers, pallet_wrap_rounds)` và hiển thị ảnh từ `frontend/public/assets/pallet/` (28 PNG — ma trận 7 lớp × 4 kiểu thùng/lớp, caption màng phim theo `pallet_wrap_rounds`). Không lưu blob ảnh trong DB.

| DB column | API camelCase | UI (gợi ý) |
|-----------|---------------|--------------|
| `pallet_cartons_per_layer` | `palletCartonsPerLayer` | Số thùng/lớp |
| `pallet_layers` | `palletLayers` | Số lớp |
| `pallet_wrap_rounds` | `palletWrapRounds` | Số vòng màng phim |

Index: `quotation_line_items_rnd_quotation_code_idx` on `(quotation_code)`. Audit: `quotation.line_items_rnd.created` / `.updated` / `.deleted`.

### 4.13.2.0.3 `quotation_line_items_rnd_print_plates` (`018` / rename `037`)

Seven rows per SKU (`plate_no` 1–7). PK **`(quotation_code, line_number, plate_no)`**; FK `(quotation_code, line_number)` → `quotation_line_items`. Renamed from `quotation_line_rnd_print_plates` in `037`.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `uuid` | PK default `gen_random_uuid()` |
| `quotation_code`, `line_number` | `text`, `int` | NOT NULL; FK → line header |
| `plate_no` | `int` | NOT NULL; CHECK 1–7 |
| `color_system`, `formula_composition`, `quota`, `trame` | `text` | nullable — Mã mực, công thức, định mức, trame |
| `anilox` | `text` | nullable — stored as text (≤ 4 digits in UI) |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL default `now()`; `touch_updated_at` on UPDATE |

Index: `quotation_line_items_rnd_print_plates_quotation_code_idx` on `(quotation_code)`. Audit actions remain `quotation.line_rnd_print_plate.*`.

---

### 4.14 `quotation_tasks`

| Column | Type | Notes |
|--------|------|-------|
| `id` | `uuid` | PK |
| `quotation_code`, `cycle_id` | `text` / `uuid` | `quotation_code` FK RESTRICT |
| `task_type` | `task_type_enum` | |
| `task_status` | `task_status_enum` | |
| `started_at`, `completed_at` | `timestamptz` | |
| `sla_started_at`, `sla_deadline_at`, `sla_completed_at` | `timestamptz` | SLA spec |
| `sla_duration_hours` | `numeric(10,2)` | snapshot at task creation (RES-011): hours of the SLA configuration version effective then, by cycle type |
| `sla_configuration_id` | `bigint` | NULL; FK → `sla_configurations(id)` RESTRICT — version used at creation (`057`; NULL for tasks created before) |
| `sla_alert_state` | `sla_alert_state_enum` | NORMAL/WARNING/OVERDUE from SLA §10.1 |

UNIQUE `(cycle_id, task_type)`.

Task inserts take `sla_duration_hours` / `sla_configuration_id` from `public.sla_task_hours(task_type, cycle_type, now())` inside the transition transaction (§4.14.1); deadline = start + hours. Exception: `sales_closing` (`059`) uses fixed hours (24 h approved / 2 h rejected) and leaves `sla_configuration_id` NULL. `sales_draft` (`061`) has **no SLA**: `sla_duration_hours`, `sla_configuration_id`, `sla_started_at`, `sla_deadline_at` stay NULL (alert state always `normal`).

Sales submit inserts one `qa_rnd_review` task with `task_status = in_progress` and `started_at` = submit time (`051`). QA saves QA data without a task; R&D completes the task to move the quotation to `executor_consolidation`. Entering `executor_consolidation` inserts the `executor_consolidation` task `in_progress` with `started_at` = entry time (`054`). EXECUTOR complete moves the quotation to `approved` / `rejected` and, in the same statement, inserts the `sales_closing` task `in_progress` for the Sales owner (`059`): SLA 24h when approved, 2h when rejected. `sales_closing` is completed only by `POST /quotations/{code}/close` (task start/complete return 409), which sets `closed`.

Draft task `sales_draft` (`061`, user decision 2026-12-08): the app inserts it `in_progress` (`started_at` = now, no SLA) on the cycle of a new draft (create, clone) and of a re-submit cycle; Sales submit completes it in the submit transaction (before inserting `qa_rnd_review`). Task start/complete return 409. Drafts created before `061` have no `sales_draft` row (no backfill); submit simply updates no row. Draft delete removes it with the other tasks. Reports by task type exclude `sales_draft`.

#### 4.14.1 `sla_configurations` (`057`, INSERT-only)

Admin SLA configuration (SLA spec §8, ADM-06..08). Every save is a new version; versions are never updated or deleted (trigger `sla_configurations_reject_mutation`), so the table is also the configuration history. No audit trigger.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `bigint` | PK, identity |
| `task_type` | `task_type_enum` | NOT NULL; CHECK `qa_rnd_review` or `executor_consolidation` |
| `new_hours`, `resubmit_hours` | `numeric(10,2)` | NOT NULL, CHECK `> 0` (24/7 hours for `new` / `re_submit` cycles) |
| `effective_from` | `timestamptz` | NOT NULL — chosen by ADMIN (app stores `max(chosen, now())`) |
| `created_at` | `timestamptz` | NOT NULL default `now()` |
| `created_by` | `text` | NOT NULL — ADMIN username (`system:migration-057` for the initial rows) |

Index `(task_type, effective_from DESC, id DESC)`. Initial rows (`057`): `qa_rnd_review` 5 / 2 h, `executor_consolidation` 2 / 2 h, effective at migration time.

**Effective version at T:** for a task type, the row with the latest `effective_from <= T` (tie → larger `id`). **`public.sla_task_hours(p_task_type, p_cycle_type, p_at)`** returns `(configuration_id, duration_hours)` of that version (`resubmit_hours` when `p_cycle_type = 're_submit'`, else `new_hours`); no version → `RAISE EXCEPTION 'SLA_CONFIGURATION_MISSING: …'` (SQLSTATE P0001), so the whole transition rolls back (SLA §9.1). The «Gần đến hạn» threshold is fixed at 50 % and not stored (ADM-008).

---

### 4.15 `quotation_attachments` (minimal — `032`)

Lifecycle scope: **quotation + line** (no `cycle_id`). S3 client path: `quotations/{quotationCode}/{lineNumber}/{section}/{attachment}` — stored as `object_key` (no bucket).

| Column | Type | Notes |
|--------|------|-------|
| `quotation_code` | `text` | PK part; FK → `quotations(quotation_code)` |
| `line_number` | `int` | PK part; CHECK ≥ 1; FK → `quotation_line_items(quotation_code, line_number)` |
| `section` | `attachment_section_enum` | PK part |
| `attachment` | `text` | PK part — file basename |
| `object_key` | `text` | NOT NULL — S3 key without bucket |
| `mime_type` | `text` | nullable |
| `file_size_bytes` | `bigint` | NOT NULL |
| `uploaded_by` | `text` | NOT NULL |
| `uploaded_at` | `timestamptz` | NOT NULL default `now()` |
| `deleted_at` | `timestamptz` | NULL — **soft delete** (ATT-013); audit as UPDATE |

PK constraint name: `quotation_line_number_attachment_pkey`.

**Soft-delete vs PK:** row keeps PK while soft-deleted; **re-upload same basename** → INSERT conflicts — app must UPDATE (undelete + metadata), hard DELETE, or use a new filename.

Indexes: `(quotation_code)`; `(quotation_code, line_number, section)` WHERE `deleted_at IS NULL` (list active; quota per line and section is app-only: 10 for `rnd`, 5 for other sections).

#### 4.15.1 `quotation_attachments_snapshot` (`045`)

Append-only versions of one living attachment. **No** `audit.capture_row_change`. The quotation still refers to the living `quotation_attachments` row. This table is history, the same role as `customers_snapshot` beside `customers`.

PK `(quotation_code, line_number, section, attachment, version)`. `version` is `numeric(16,0)`, `max + 1` per file. FK to `quotation_attachments` **ON DELETE CASCADE** (a hard delete removes that file's versions). Soft delete stays on the living row and appends a version.

| Column | Type | Notes |
|--------|------|-------|
| Identity | | Same four columns as the living PK |
| `version` | `numeric(16,0)` | PK part |
| `object_key`, `mime_type`, `file_size_bytes`, `uploaded_by`, `uploaded_at`, `deleted_at` | | Copied from the living row |
| `snapshot_at` | `timestamptz` | NOT NULL default `now()` |
| `snapshot_by` | `text` | `audit.actor_username` at capture. Not compared |

**Compare-for-append:** `object_key`, `mime_type`, `file_size_bytes`, `uploaded_by`, `deleted_at`. Excludes `uploaded_at`, `snapshot_at`, `snapshot_by`.

**`quotation_attachments_snapshot_capture(...)`:** locks the living row; if it matches the latest version, returns; otherwise inserts the next version. Does not change the living row.

**Deferred triggers:** AFTER INSERT; AFTER UPDATE OF the five compared columns. DELETE does not append a version.

Index: `(quotation_code, line_number, section, attachment, version DESC)`.

---

#### 4.15.2 `quotation_cycle_attachments` (`053`, INSERT-only)

Which file version a workflow cycle used. The app writes it when R&D completes the shared task `qa_rnd_review`, in the same transaction: one row per living `rnd` file (`deleted_at IS NULL`) with its latest `quotation_attachments_snapshot.version`. Rows stay even when the living file is later soft-deleted or replaced. A trigger blocks UPDATE and DELETE; no audit trigger.

| Column | Type | Notes |
|--------|------|-------|
| `cycle_id` | `uuid` | PK part; FK → `workflow_cycles(id)` RESTRICT |
| `quotation_code`, `line_number`, `section`, `attachment`, `version` | | PK part; FK → `quotation_attachments_snapshot` PK, RESTRICT |
| `captured_at` | `timestamptz` | NOT NULL default `now()` |
| `captured_by` | `text` | app username |

Index: `(quotation_code, cycle_id)`.

---

### 4.16 `quotation_revisions` (INSERT-only)

| Column | Type |
|--------|------|
| `id` | `uuid` | PK |
| `quotation_code`, `cycle_id` | `text`, `uuid` |
| `revision_number` | `int` | UNIQUE `(quotation_code, revision_number)` |
| `revision_code` | `text` |
| `snapshot_jsonb` | `jsonb` | NOT NULL |
| `created_at`, `created_by` | |

Milestones: Submit, Re-submit submit (app policy). Block UPDATE/DELETE in DB (trigger `RAISE` recommended).

---

### 4.17 `quotation_workflow_events` (append-only)

| Column | Type |
|--------|------|
| `id` | `bigserial` | PK |
| `quotation_code`, `cycle_id` | `text`, `uuid` |
| `from_status` | `workflow_status_enum` | NULL |
| `to_status` | `workflow_status_enum` | NOT NULL |
| `action_type` | `workflow_action_type_enum` |
| `actor_username`, `actor_role` | `text` |
| `action_at` | `timestamptz` | default `now()` |
| `action_note` | `text` | NULL |

**Single writer:** application inserts on workflow transition (State machine §14). **Do not** also auto-insert from a trigger on `quotations.workflow_status` — avoids duplicate timeline rows. Audit each INSERT via trigger.

Block UPDATE/DELETE in DB (trigger `RAISE` recommended).

---

### 4.18 `quotation_cycle_line_results` (INSERT-only, `063`)

EXECUTOR result of each SKU for a cycle that has ended. `quotation_line_execution` holds one row per SKU (not per cycle) and re-submit clears it, so the app copies it here first, in the same transaction as `POST /quotations/{code}/resubmit/prepare`. The draft re-submit form and the «Kết quả» tab read it as «Kết quả vòng trước».

| Column | Type | Constraints |
|--------|------|-------------|
| `cycle_id` | `uuid` | PK part; FK → `workflow_cycles(id)` ON DELETE RESTRICT — the cycle that ended |
| `quotation_code` | `text` | NOT NULL; FK → `quotations(quotation_code)` ON DELETE RESTRICT |
| `line_number` | `int` | PK part; CHECK ≥ 1 |
| `item_name` | `text` | NULL — copied from `quotation_line_items` |
| `unit_price` | `numeric(18,2)` | NULL — copied from `quotation_line_execution` |
| `executor_rejected` | `boolean` | NOT NULL, default `false` |
| `executor_rejection_reason` | `text` | NULL |
| `captured_at` | `timestamptz` | NOT NULL, default `now()` |
| `captured_by` | `text` | NULL — Sales username |

Index `(quotation_code, cycle_id)`. Trigger `quotation_cycle_line_results_reject_mutation` blocks UPDATE / DELETE. Not audited (insert-only copy).

**SKU carried from the previous cycle:** `quotation_line_items.created_at` < `workflow_cycles.created_at` of the current `re_submit` cycle (no extra column). A SKU added, or deleted and added again, during the re-submit draft is newer than the cycle. Quotations re-submitted before `063` have no rows here (the old values were already cleared).

---

## 5. Audit platform (DB triggers + session context)

### 5.1 Session variables (set by DB client)

Before any audited DML in a transaction:

```sql
SELECT set_config('audit.actor_username', :username, true);
SELECT set_config('audit.actor_role', :role, true);
SELECT set_config('audit.request_id', :request_id, true);
```

(`true` = LOCAL to current transaction.)

### 5.2 Trigger function and attached tables

- One reusable function: `audit.capture_row_change()` (extended in **`013_audit_quotation.sql`**, replaced again in **`014`**, **`015`**, **`017`**, **`018`**, **`025`**, **`035`**, **`037`**, and **`041`**).
- Attach **AFTER INSERT OR UPDATE OR DELETE** on:

**Customer (existing):**

- `customers`
- `customer_contacts`
- `customer_sales_relations`

**Quotation (mutable business tables):**

- `quotations`
- `workflow_cycles`
- `quotation_sales_data`
- `quotation_line_items`
- `quotation_line_items_sales`
- `quotation_line_execution`
- `quotation_line_items_qa`
- `quotation_line_items_rnd`
- `quotation_line_items_rnd_print_plates`
- `quotation_executor_consolidation`
- `quotation_tasks`
- `quotation_attachments` (soft-delete = UPDATE when `deleted_at` set)

**Append-only (INSERT audit only; block UPDATE/DELETE on table):**

- `quotation_revisions`
- `quotation_workflow_events`

**Scoping in `capture_row_change()`:**

- `customers` → `customer_id = row id`; `quotation_code` NULL
- `customer_contacts`, `customer_sales_relations` → `customer_id` from row
- Any quotation-domain row with `quotation_code` column → set `audit_events.quotation_code`
- `quotations` → `entity_id = quotation_code`; also set `customer_id` from row when draft
- Payload tables whose PK is `workflow_cycle_id` (`quotation_sales_data`, `quotation_executor_consolidation`) use `workflow_cycle_id::text` as `entity_id`
- Line header and line children → `entity_id = quotation_code || ':' || line_number` (`quotation_line_items_rnd_print_plates` appends `:` || `plate_no`)
- `quotation_attachments` → `entity_id = quotation_code:line_number:section:attachment`
- Child rows without `customer_id` → resolve `customer_id` from `quotations` via `quotation_code` when non-draft snapshot path does not apply

### 5.3 Semantic `action` (derive in trigger)

**Customer (unchanged):**

| Table | Operation | `action` |
|-------|-----------|----------|
| customers | INSERT | `customer.created` |
| customers | UPDATE (status → inactive) | `customer.deactivated` |
| customers | UPDATE (status → active) | `customer.activated` |
| customers | UPDATE (other) | `customer.updated` |
| customers | DELETE | `customer.deleted` |
| customer_contacts | INSERT | `contact.created` |
| customer_contacts | UPDATE (is_primary true) | `contact.primary_changed` or `contact.updated` |
| customer_contacts | UPDATE (`status` → `0`) | `contact.deactivated` |
| customer_contacts | UPDATE (`status` → `1`) | `contact.activated` |
| customer_contacts | UPDATE (other) | `contact.updated` |
| customer_contacts | DELETE | `contact.deleted` |
| customer_sales_relations | INSERT | `relation.added` |
| customer_sales_relations | UPDATE (status → inactive) | `relation.removed` |
| customer_sales_relations | UPDATE (other) | `relation.updated` |
| customer_sales_relations | DELETE | `relation.deleted` |

**Quotation (prefix `quotation.`):**

| Context | Example `action` |
|---------|------------------|
| quotations INSERT | `quotation.created` |
| quotations → `cancelled` | `quotation.cancelled` |
| quotations `workflow_status` change | `quotation.status_changed` |
| quotations `business_outcome` change | `quotation.outcome_changed` |
| quotations UPDATE (other) | `quotation.updated` |
| workflow_cycles INSERT | `quotation.cycle.created` |
| workflow_cycles UPDATE | `quotation.cycle.updated` |
| quotation_sales_data UPDATE | `quotation.sales.updated` |
| quotation_line_items INSERT | `quotation.line_item.created` |
| quotation_line_items UPDATE | `quotation.line_item.updated` |
| quotation_line_items DELETE | `quotation.line_item.deleted` |
| quotation_line_items_sales INSERT/UPDATE/DELETE | `quotation.line_items_sales.created` / `.updated` / `.deleted` |
| quotation_line_execution INSERT/UPDATE/DELETE | `quotation.line_execution.created` / `.updated` / `.deleted` |
| quotation_line_items_qa INSERT/UPDATE/DELETE | `quotation.line_items_qa.created` / `.updated` / `.deleted` |
| quotation_line_items_rnd INSERT/UPDATE/DELETE | `quotation.line_items_rnd.created` / `.updated` / `.deleted` |
| quotation_line_items_rnd_print_plates INSERT/UPDATE/DELETE | `quotation.line_rnd_print_plate.created` / `.updated` / `.deleted` |
| quotation_executor_consolidation UPDATE | `quotation.executor_consolidation.updated` |
| quotation_tasks UPDATE (status → completed) | `quotation.task.completed` when detectable, else `quotation.task.updated` |
| quotation_attachments INSERT | `quotation.attachment.added` |
| quotation_attachments UPDATE (`deleted_at` set) | `quotation.attachment.removed` |
| quotation_revisions INSERT | `quotation.revision.recorded` |
| quotation_workflow_events INSERT | `quotation.workflow.event` |

Optional later: `audit.emit_event()` SECURITY DEFINER for non-row events.

### 5.4 Envers replacement (quotation)

| Doc (Envers) | INLA-S |
|--------------|--------|
| Per-field entity revision | `audit_events.old_data` / `new_data` on each DML |
| Historical API | Query `audit_events` + `quotation_revisions.snapshot_jsonb` |
| Submit / Re-submit marker | INSERT `quotation_revisions` + `quotation_workflow_events` |

---

## 6. Business rules enforced outside DB (document for app)

| Rule | Layer |
|------|--------|
| Business customer needs ≥1 active contact before quotation submit | Lambda / quotation module |
| Individual may have zero contacts | App |
| Only one primary active contact per customer | DB partial unique (`019`) + App (clear old primary on promote, CON-R01) |
| SALES create → auto junction row for creator | App |
| Cannot hard delete customer with quotations | FK RESTRICT + app |
| Email format validation | App |
| MST / phone format | DB CHECK (`019`) + App (province closed list) |
| Customer company email | Optional in DB (`020`); format when non-null — App. Contact email still required — App + NOT NULL on `customer_contacts`. |
| QUO-016–022 draft, submit, cancel | App |
| Workflow transitions (State machine §6–13) | App; DB stores status only |
| Parallel QA/RND join atomic (TR-09) | App |
| SLA alert computation (SLA §10.1) | App or scheduled job; persist `sla_alert_state` on **`quotation_tasks` only** |
| Task status / SLA timestamps | **`quotation_tasks` only** — one task per role per cycle. Role payload tables hold business fields only. |
| ATT / CLN / RES / outcome rules | App |
| Line child rows | Creating a line in draft inserts the line header, one `quotation_line_items_sales` row, one `quotation_line_execution` row, one empty `quotation_line_items_qa`, one empty `quotation_line_items_rnd`, and seven `quotation_line_items_rnd_print_plates` in the same transaction. Deleting a draft line deletes all children first (`ON DELETE RESTRICT`). |
| Quotation business rules (`043`) | DB, only when `workflow_status <> draft`: layer/flute, paper prefix, dimensions, quantity, quantity unit, production volume pair, BM02 moisture/lamination/print/weight/bundle, R&D pallet bounds, and required `item_name` / `flute_type`. `assert_quotation_submitted_rules` runs on child writes and again when `workflow_status` leaves `draft`. Draft skips these. PK/FK, `line_number`, `plate_no`, username lowercase, draft/snapshot pair, and cancelled pair stay on every status. `cancelled` is not draft, so those rules apply. |
| Executor consolidation complete (`054`) | App. Every SKU is either priced (`unit_price > 0`, not rejected) or rejected with a reason and no price. At least one priced SKU → `quotations.workflow_status = approved` (`business_outcome = not_updated`); every SKU rejected → `rejected`. The same statement opens the `sales_closing` task (24h / 2h). Do not implement this rollup in SQL. |
| Sales close (`059`, QUO-13) | App, `POST /quotations/{code}/close`, Sales owner only, while `sales_closing` is open. Approved: every SKU not rejected by EXECUTOR gets `sales_won` + price or lost reason; `business_outcome` = `won` if any SKU is won, else `lost`. Rejected: no line input, `business_outcome` stays `not_updated`. Both → `workflow_status = closed`, task completed, event `close`. |

---

## 7. Migration files

Applied from `backend/db` with `DATABASE_URL=... npm run migrate`. No `001_enable_extensions`: `gen_random_uuid()` is built in.

| Order | File | Content |
|-------|------|---------|
| 1 | `002_audit_platform.sql` | schema `audit`, `audit.capture_row_change()`, `audit_events`, indexes (customer scope only) |
| 2 | `003_customer_enums.sql` | customer enums |
| 3 | `004_customers_core.sql` | `customer_code_seq`, `customers`, audit triggers |
| 4 | `005_customer_contacts.sql` | contacts + triggers |
| 5 | `006_customer_sales_relations.sql` | sales relations + triggers |
| 6 | `007_quotation_enums.sql` | §3 quotation enums |
| 7 | `008_quotations_core.sql` | `quotation_code_seq`, `next_quotation_code()`, `quotations` (no `current_cycle_id` FK yet) |
| 8 | `009_workflow_cycles.sql` | `workflow_cycles`; add `quotations.current_cycle_id` FK |
| 9 | `010_quotation_cycle_payload.sql` | snapshots + sales + qa/rnd/executor/accounting/director tables |
| 10 | `011_quotation_tasks_attachments.sql` | `quotation_tasks`, `quotation_attachments` |
| 11 | `012_quotation_history.sql` | `quotation_revisions`, `quotation_workflow_events`, append-only guards |
| 12 | `013_audit_quotation.sql` | `audit_events.quotation_id`, index, replace `audit.capture_row_change()`, all quotation audit triggers |
| 13 | `014_bm03_qa_rnd_development_minutes.sql` | QA-09…15 columns; RND-11 `production_plan`; drop RND date columns; `quotation_development_minutes`; extend audit + trigger |
| 14 | `015_quotation_line_items.sql` | `quotation_line_items`; backfill from sales; drop EXC-04 + `unit_price_per_piece`; line-item audit |
| 15 | `016_qa_rnd_line_jsonb.sql` | Per-line `qa_line_data` / `rnd_line_data` on the cycle QA and R&D rows. Superseded by `017` (those tables are dropped). |
| 16 | `017_line_qa_rnd_director.sql` | `UNIQUE (id, workflow_cycle_id, quotation_id)` on lines; `quotation_line_qa`, `quotation_line_rnd`, `quotation_line_director`; backfill; drop cycle QA, R&D, and director tables; audit uses `line_item_id` |
| 17 | `018_line_rnd_inputs.sql` | Per-line R&D text columns; `quotation_line_rnd_print_plates`; backfill from `quotation_development_minutes.payload`; print-plate audit |
| 18 | `019_customer_mvp_validation.sql` | CHECK `tax_id`, `phone`; partial unique active primary contact; `customers(phone)` index |
| 19 | `020_customers_email_nullable.sql` | `customers.email` DROP NOT NULL; normalize `''` → NULL |
| 20 | `021_quotation_line_qa_ui_fields.sql` | Full `QaLineDataRow` columns + `run_paper_structures jsonb` |
| 21 | `022_bm02_quotation_line_sales.sql` | BM02 line columns; `ink_coverage_band_enum`; inner backfill |
| 22 | `023_bm02_line_production_and_product_desc.sql` | BM02 UI: box category/style, moisture, lamination, outer coating; print/ink CHECKs |
| 23 | `024_bm02_line_sales_seed_backfill.sql` | Dev data backfill: all lines satisfy `validateSalesLineRow` (no new NOT NULL) |
| 24 | `025_line_sales_regions_and_execution.sql` | Split wide line into header + 4 sales tables + execution; backfill; `quotation_line_items_flat_v`; audit on new tables |
| 25 | `026_customer_contacts_snapshot.sql` | Contact history snapshot; living row reshape; `customer_contact_snapshot_capture()` |
| 26 | `027_customer_contacts_snapshot_by.sql` | `customer_contacts_snapshot.snapshot_by` from `audit.actor_username` on insert |
| 27 | `028_customer_contacts_created_by.sql` | `created_by` on contact + snapshot; immutable on living row |
| 29 | `029_customers_snapshot.sql` | Customer snapshot + contact copies; living `customers` reshape; deferred capture |
| 30 | `030_quotation_header_snapshot.sql` | Header customer/contact/source copies (renamed `*_snapshot` in `050`) + `quotations_snapshot`; living `quotations` reshape; `BG-yymmdd-NNN` codes |
| 31 | `031_drop_executor_intake_enums.sql` | Remap `executor_intake` status; parallel QA/R&D tasks |
| 32 | `032_quotation_natural_keys.sql` | Natural PKs; truncate dev quotation domain; drop `quotation_line_items_flat_v`; attachments minimal schema; `audit_events.quotation_code` |
| 33 | `033_quotation_line_items_summary.sql` | Landing SKU summary on `quotation_line_items`; denormalized `customer_*` / `contact_full_name` on `quotations` |
| 34 | `034_quotation_line_items_code.sql` | Rename line summary `fg_code` → `code` on `quotation_line_items` |
| 35 | `035_quotation_line_items_sales.sql` | BM02 Sales expand read model + backfill; audit trigger |
| 36 | `036_quotation_line_items_quantity_units.sql` | `quantity_unit`, `production_volume`, `production_volume_unit` on line summary |
| 37 | `037_quotation_line_items_qa_rnd.sql` | QA/R&D expand tables + backfill; drop legacy QA/R&D; rename print plates; audit |
| 38 | `038_quotation_line_items_rnd_pallet.sql` | R&D pallet stacking ints on `quotation_line_items_rnd` |
| 39 | `039_quotation_line_items_sales_paper_structure.sql` | Replace sales `paper_structure_note` with `paper_structure_1`…`_7`; deferred check against `layer_count` |
| 40 | `040_line_layer_count_flute_rules.sql` | `layer_count` ∈ {2,3,5,7}; `flute_type` pair; paper prefix tightened. The deferred layer match added here is removed in `041`. |
| 41 | `041_drop_bm02_line_sales_source_tables.sql` | Drop the four BM02 sales source tables, their audit and touch triggers, and the deferred `layer_count` match. `quotation_line_items_sales` is the only sales table. |
| 42 | `042_quotation_code_quo_mask.sql` | `QUO-YYMMDD-XXX-NN` via `next_quotation_code(sales_username, user_id)`; per-user daily counter; drop `quotations.quotation_code` default; drop `quotation_sales_data.customer_request_no`. |
| 43 | `043_draft_skips_business_rules.sql` | Business checks become `assert_quotation_submitted_rules`, skipped while `workflow_status = draft`, including when status leaves draft. |
| 45 | `045_quotation_attachments_snapshot.sql` | Append-only `quotation_attachments_snapshot`; compare-and-append on living attachment changes. Customer snapshot rules unchanged. |
| 46 | `046_remove_accounting_step.sql` | Accounting leaves the workflow: consolidation gains payment terms, VAT, final value (backfilled); `accounting_review` quotations move to `director_review`; open accounting tasks removed; missing consolidation / director tasks created. Enum value and `quotation_accounting_data` kept for history. |
| 47 | `047_quotation_client_request_id.sql` | `quotations.client_request_id` + partial unique index: a repeated create POST returns the same draft. |
| 48 | `048_quotation_code_seq_3digits.sql` | `next_quotation_code` returns `QUO-YYMMDD-XXX-NNN`: sequence padded to 3 digits, daily limit 999 (was `01`…`99`). Existing codes are not rewritten. |
| 49 | `049_drop_quotation_sales_header_fields.sql` | Drop `quotation_sales_data.sales_note`, `printing_description`, `delivery_location`, `desired_delivery_time`, `additional_requirements`: the customer removed the BM02 header from the software. Notes and delivery place stay per line. |
| 50 | `050_quotation_header_snapshot_naming.sql` | Rename `quotation_customer_images` → `quotation_customer_snapshot`, `quotation_contact_images` → `quotation_contact_snapshot`, `quotation_source_images` → `quotation_source_snapshot` (constraints renamed with them); drop unused `quotation_customer_snapshots` and remove it from `audit.capture_row_change()`. Forward-only. |
| 51 | `051_merge_qa_rnd_review_task.sql` | One shared task for QA and R&D: cycles with only `qa_review` keep it as the shared row; open quotations in `qa_rnd_review` get their shared task set `in_progress` (completed R&D tasks reopened); all `qa_review` rows deleted; enum value `rnd_review` renamed `qa_rnd_review`. `qa_review` stays as a dead enum value. Forward-only. |
| 52 | `052_qa_form_logic.sql` | QUO-06: add `quotation_line_items_qa.run_moisture_resistance` (text) and `run_moisture_resistance_tc` (`numeric(18,2)`), no CHECK (app validates); drop 45 unused QA columns (sample/KCG/quality, flat and `run_*` flat paper layers). `run_paper_structures` is the only QA paper source. No data rewrite. Forward-only. |

| 53 | `053_rnd_form_logic.sql` | QUO-07: drop `quotation_development_minutes` (no meeting content in the software) and remove it from `audit.capture_row_change()`; add INSERT-only `quotation_cycle_attachments` (file versions a cycle used, written at R&D complete). Forward-only. |
| 54 | `054_executor_consolidation_logic.sql` | QUO-08: drop `quotation_executor_consolidation.final_quotation_value`; add `quotation_line_execution.executor_rejected` / `executor_rejection_reason`; open `executor_consolidation` tasks `pending` → `in_progress`. Forward-only. |
| 55 | `055_remove_director_accounting.sql` | DIRECTOR and ACCOUNTING read-only on quotations; workflow ends at consolidation. Quotations in `director_review` / `accounting_review` back to `executor_consolidation` (Executor task reopened `in_progress`, SLA restarts). Delete director/accounting tasks, workflow events, `accounting` attachments and audit rows; drop `quotation_line_director`, `quotation_accounting_data`, `director_decision_enum`; recreate `workflow_status_enum`, `task_type_enum`, `attachment_section_enum` without the removed values (attachment snapshot FKs and functions recreated). Forward-only. |
| 56 | `056_recompile_submitted_rules_after_enum_swap.sql` | `CREATE OR REPLACE` `assert_quotation_submitted_rules` with the unchanged body so pooled backends recompile it after the `055` enum swap (stale type OID → "cache lookup failed for type"). No behaviour change. Forward-only. |
| 57 | `057_sla_configurations.sql` | Admin SLA configuration: INSERT-only versioned `sla_configurations` (hours per task type for new / re-submit cycles, `effective_from`), seeded with the former app constants (5 / 2 h, 2 / 2 h); `public.sla_task_hours(task_type, cycle_type, at)` (missing → `SLA_CONFIGURATION_MISSING`); `quotation_tasks.sla_configuration_id` FK. Forward-only. |
| 58 | `058_sales_closing_enums.sql` | Add enum values `closed` (`workflow_status_enum`), `sales_closing` (`task_type_enum`), `close` (`workflow_action_type_enum`). Separate file because new enum values can only be used after commit; `npm run migrate` runs with `--no-single-transaction`. Forward-only. |
| 59 | `059_sales_closing.sql` | QUO-13: add `quotation_line_execution.sales_won`, `sales_actual_unit_price`, `sales_lost_reason` with CHECK `quotation_line_execution_sales_result_chk`; `sent_to_customer` → `not_updated` and CHECK `quotations_business_outcome_no_sent_chk`; approved quotations with `won` / `lost` → `closed` (event `close`); other approved and all rejected quotations get a `sales_closing` task `in_progress` (24h / 2h from migrate time). Forward-only. |
| 60 | `060_drop_executor_intake.sql` | Executor intake removed from the product (user decision 2026-12-08): drop table `quotation_executor_intake`; delete `executor_intake` attachments (rows, snapshots, cycle captures; objects stay in the bucket); recreate `attachment_section_enum` without `executor_intake` (snapshot FKs and functions recreated as in `055`); `audit.capture_row_change()` without the table; delete its audit rows. Forward-only. |
| 61 | `061_sales_draft_task_type.sql` | Add enum value `sales_draft` (`task_type_enum`) for the Sales draft task (no SLA, user decision 2026-12-08). Enum only: no backfill of existing drafts. Forward-only. |
| 62 | `062_drop_quotation_line_items_code.sql` | Drop `quotation_line_items.code` (FGCODE, «mã thùng»; `033`/`034`): removed from UI, API and DB (user decision 2026-12-08). Data is dropped. Forward-only. |
| 63 | `063_cycle_line_results.sql` | Re-submit (user decision 2026-12-09): INSERT-only `quotation_cycle_line_results` — EXECUTOR result per SKU of the cycle that ended, copied at `resubmit/prepare` before the execution values are cleared. No backfill. Forward-only. |

Next migration: `064` (when needed).

**Dev seed discipline:** rows inserted by `npm run seed:quotations:dev` must pass **`validateSalesLineRow`** (`backend/quotation/src/services/lineItems.js`); `assertBm02LineSeed` in `seeds/dev/seed-quotations-dev.js` enforces this before INSERT (flattened from nested BM02 builder). Sales fields are inserted on `quotation_line_items_sales`. Run `seed:quotations:dev:down` then `seed:quotations:dev` after `045`. Each seeded quotation inserts one living sales attachment on line 1; the deferred trigger writes snapshot version 1. The earliest seeded quotation then changes `file_size_bytes`, which writes version 2.

**FK order rationale:** `quotations` references customers/contacts; cycles reference quotations; `current_cycle_id` references cycles after cycles exist; payload tables reference cycles; line items reference the cycle; per-line QA/R&D rows and print plates reference the line; tasks/attachments reference quotation + cycle; history tables reference quotation + cycle; audit function replacement follows the tables it names.

---

## 8. Out of scope (current DB pass)

- **Customer list search (`q`) including phone** — UI placeholder mentions SĐT; DB has btree on `phone` only. Extend **`backend/customer`** list handler (e.g. add `phone ILIKE` or enable `pg_trgm` on Neon and add GIN index) — not this migration.
- **`pg_trgm` extension** — not created in `002`–`019`; fuzzy/substring phone search deferred until product enables extension on Neon.
- Similarity scoring / ranking persistence
- S3 / malware scan
- Row-level security (RLS)
- Province master data
- Full-text search indexes
- Workflow transition **logic** in SQL (storage only)
- `audit.emit_event` unless needed during implementation

---

## 9. Dev seed

Development only. `npm run seed:dev` reads `backend/repo/customers.tsv` and `backend/repo/sales-label-map.json`. Not under `migrations/`. Run only after `npm run migrate` on a Neon dev branch. Do not run in production.

---

## 10. DB agent instructions

1. Read this file for customer + quotation + shared audit shape.
2. Quotation drafts in `repo/` must match this file after merge; reconcile docx via `document-index.md` when enums conflict.
3. Migrations through **`022`** are implemented. The next forward-only file is **`023`**.
4. `audit.capture_row_change()` extended in **`013`**, **`014`**, **`015`**, **`017`**, and **`018`** (customer semantics preserved). `016` did not change the function.
5. Contract check: integrate `DATABASE_URL` from `contracts/change-request-backend.ts` SYNC blocks when present; delete consumed SYNC only after verify.
