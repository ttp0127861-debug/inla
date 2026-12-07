# QA UI fields — `quotation_line_qa`

All `QaLineDataRow` keys from `frontend/src/api/quotations.ts` map through `quotation/src/services/qaLineColumns.js` (GET, PUT, complete of the shared task `qa_rnd_review`).

DB columns match `QA_LINE_COLUMN_MAP` in that module (including `run_paper_structures` jsonb).
