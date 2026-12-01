# Dev seeds (`backend/db`)

## Quotation scenarios (`seed-quotations-dev.js`)

Requires `DATABASE_URL` and migrations through **`045_quotation_attachments_snapshot.sql`**.

```powershell
cd backend/db
npm run migrate
npm run seed:quotations:dev:down   # when re-seeding
npm run seed:quotations:dev
```

Each seeded line is checked with **`assertBm02LineSeed`** on a flattened BM02 row (mirrors `validateSalesLineRow` in `backend/quotation`). Inserts go to `quotation_line_items` (header), `quotation_line_items_sales`, and `quotation_line_execution`. After seed, a SQL post-check rejects lines missing `box_category`, `box_style`, `delivery_location`, `outer_coating`, or `paper_structure_1`.

Optional: run `npm test` in `backend/quotation` (`bm02-validation.test.js`) when changing literals or validation.
