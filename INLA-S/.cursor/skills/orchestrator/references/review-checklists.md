# Module review checklists

## document/

- [ ] Change maps to a baseline file or is recorded in `spec-deltas/`
- [ ] State machine / roles / fields consistent across related specs
- [ ] Open questions in `Open_Questions_Assumptions_*.md` addressed or explicitly deferred

## terraform/

- [ ] App-facing values in root `outputs.tf` (not only subdir outputs)
- [ ] No hard-coded ARNs/URLs meant to be outputs
- [ ] HCL within `versions.tf` constraints
- [ ] IAM least-privilege; API GW wiring coherent with backend expectations

## backend/ (parent)

- [ ] Each sub-module owns its `openapi.yaml`; no reliance on legacy `api-spec.yaml` / `api-spec:merge`
- [ ] Cross-module change minimized and documented

## backend/db/

- [ ] Migrations align with `document/` data model and `document-index.md` if updated
- [ ] `DATABASE_URL` convention; no alternate env var names in code

## backend/users | customer | quotation | s3

- [ ] OpenAPI matches handlers
- [ ] Permissions align with `Role_Permission_Matrix_*.md` where applicable
- [ ] DB lambdas fail fast if `DATABASE_URL` missing (customer, quotation); s3 has no database access at all
- [ ] s3: every presign PUT/GET and object delete asks the quotation Lambda first (`checkStorageAccess`; not allowed → 404, invoke error → 500); section `qa` → 403 for every role before asking (QUO-06)

## frontend/

- [ ] Screens trace to `Screen_Inventory_*.md` / UI workflow spec
- [ ] API calls, types and field validation match the owning module's `backend/<module>/openapi.yaml`
- [ ] Auth flows align with Cognito outputs (via env/config, not hard-coded pool ids)

## Integration

- [ ] End-to-end workflow step identifiable in UI + API + spec
- [ ] Contract sync path understood if infra changed (SYNC blocks consumed)