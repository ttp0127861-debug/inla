# Dev seeds (`backend/db`)

## Quotation scenarios (`seed-quotations-dev.js`)

Requires `DATABASE_URL`, migrations through **`056_recompile_submitted_rules_after_enum_swap.sql`**, and AWS credentials that can write the dev attachments bucket (`AWS_PROFILE=inla-admin`).

```powershell
cd backend/db
$env:AWS_PROFILE = "inla-admin"
npm run migrate
npm run seed:quotations:dev:down   # when re-seeding
npm run seed:quotations:dev
```

Each seeded line is checked with **`assertBm02LineSeed`** on a flattened BM02 row (mirrors `validateSalesLineRow` in `backend/quotation`). Inserts go to `quotation_line_items` (header), `quotation_line_items_sales`, and `quotation_line_execution`. After seed, a SQL post-check rejects lines missing `box_category`, `box_style`, `delivery_location`, `outer_coating`, or `paper_structure_1`.

### Attachments (section `sales`, `rnd`)

Only the file sections that the app uses are seeded: one `sales` file per quotation (`yeu-cau-khach.pdf`, line 1, uploaded by the sales owner) and, from `executor_consolidation` onwards, one `rnd` file per line (`ban-ve-rnd.pdf`, uploaded by `test.rnd@inla.vn`). No `qa` / `executor_*` files.

Every living attachment row also gets a real PDF object in S3 at its `object_key`, with the same MIME and size as the DB row, so presign GET → S3 GET returns 200 like a file uploaded through the app. The seed checks bucket access (HeadBucket) before writing the DB; `--down` deletes those objects after the DB rows are removed.

- `SEED_ATTACHMENTS_BUCKET`: bucket, default `inla-s-dev-quotation-attachments` (must start with `inla-s-dev-`).
- `AWS_REGION`: default `ap-southeast-1`.

Optional: run `npm test` in `backend/quotation` (`bm02-validation.test.js`) when changing literals or validation.
