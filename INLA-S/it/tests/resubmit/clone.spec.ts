import { randomUUID } from "node:crypto";
import { NON_SALES_ROLES } from "../../lib/accounts.ts";
import { apiCall, apiNoAuth, session, type Session } from "../../lib/client.ts";
import {
  createDraftFor,
  errorMessage,
  eventsOf,
  lineSalesOf,
  objectStatus,
  openTasksOf,
  readDetail,
  revisionsOf,
  RUN_TAG,
  sales2Session,
  submittableLine,
  submitViaApi,
} from "../../lib/data.ts";
import { completeExecutorOk, createExecutorQuotation, executorBody, priced, rejectLine, readExecutor, saveExecutorOk } from "../../lib/executor.ts";
import { fullQa, expectStored as expectQaStored, createQaQuotation, qaSalesLine, readQa } from "../../lib/qa.ts";
import { attachmentId, deleteFile, expectRndStored, fullRnd, platesOf, readRnd, RND_TEXT_KEYS, storageKey, uploadFile } from "../../lib/rnd.ts";
import { codesCleanedAfterAll, expect, inPool, prepared, test, useSitCustomer } from "../../lib/test.ts";
import type { CloneOptionsResponse, QuotationLineItemSales } from "../../lib/api/index.ts";

/**
 * CLN-I. Sao chép báo giá (QUO-14), làm lại 2026-12-17: `POST /quotations/{code}/clone` và `GET /quotations/{code}/clone-options`.
 * Chỉ API. Validation giá trị body (`parseClone`) và logic từng bước là UT backend (`clone-validation.test.js`,
 * `clone-quotation.test.js`, `clone-through-step.test.js`); ở đây chỉ phần cần hệ thống thật: quyền theo vai × trạng thái nguồn,
 * phạm vi dữ liệu, và dữ liệu / trạng thái / task / lịch sử của bản sao sau thao tác.
 *
 * Quy tắc (design clone-redo-20261217-2230):
 * - Sales chủ clone NHÁP của mình → bản sao `draft`, chỉ dữ liệu Sales; không gửi `copyThroughStep`.
 * - ADMIN clone mọi báo giá KHÁC nháp, `copyThroughStep` bắt buộc, cộng dồn; bản sao thuộc Sales chủ nguồn.
 * - Nguồn nháp mà không phải Sales chủ (kể cả ADMIN) → 404; non-draft mà không phải ADMIN → 403.
 *
 * File đính kèm (2026-12-18): file của bước nào đi theo đúng bước đó (sales → rnd → executor_consolidation), chỉ file còn sống;
 * object S3 được chép sang key của mã mới. Nguồn có file: D (1 file Sales), A (file R&D mỗi dòng + 1 file EXECUTOR), R (file R&D).
 *
 * Dữ liệu dựng một lần (4 nguồn) + tối đa 7 bản sao:
 * - D: nháp 2 dòng (Sales), dòng 1 có 1 file Sales.        - Q: `qa_rnd_review` 1 dòng, chưa có dữ liệu QA/R&D (chỉ qua sales_draft, sales_submitted).
 * - A: `approved` 2 SKU (SKU 1 có giá + ghi chú, SKU 2 bị từ chối), QA và R&D đầy đủ.
 * - R: `rejected` 1 SKU, QA và R&D đầy đủ.
 * Bản sao: D→1 (Sales), A→4 (mọi bước), R→1 (executor → rejected), Q→1 (sales_submitted). Tất cả vào danh sách dọn trong `afterAll`.
 */
const sit = useSitCustomer();
const leaked = codesCleanedAfterAll(); // bản sao (và mã sinh ngoài ý muốn nếu vai bị chặn lại clone được)

type Snap = {
  header: unknown;
  lines: unknown;
  events: unknown;
  revisions: unknown;
  lineSales: QuotationLineItemSales[];
  owner: string | undefined;
  customerId: string | null | undefined;
  contactId: string | null | undefined;
  count: number;
};

const SALES_FILE = "cln-d1.png";
const DELETED_FILE = "cln-d2-deleted.png"; // tải rồi xóa mềm trước khi clone: không được đi theo
const QA_SALES_FILE = "cln-q1.png"; // nguồn non-draft có file Sales: ADMIN clone phải chép file này ở mọi bước
const EXEC_FILE = "cln-exec-1.pdf";
const LAYERS_A = [3, 5] as const;
const LAYERS_1 = [3] as const;

async function snapshotOf(code: string, count: number): Promise<Snap> {
  const sales = session("sales");
  const detail = await readDetail(sales, code);
  return {
    header: detail.quotation,
    lines: detail.lineItems,
    events: await eventsOf(sales, code),
    revisions: await revisionsOf(sales, code),
    lineSales: await Promise.all(Array.from({ length: count }, (_, i) => lineSalesOf(sales, code, i + 1))),
    owner: detail.quotation.salesOwnerUsername,
    customerId: detail.quotation.customerId,
    contactId: detail.quotation.contactId,
    count,
  };
}

const data = prepared(async (codes) => {
  const sales = session("sales");
  const executor = session("executor");
  const customer = sit();

  const draftP = async () => {
    const code = await createDraftFor(sales, customer, [
      submittableLine(1, `${RUN_TAG} CLN nháp 1`),
      submittableLine(2, `${RUN_TAG} CLN nháp 2`, { quantity: 2500, itemName: `${RUN_TAG} CLN nháp 2` }),
    ]);
    codes.push(code);
    const up = await uploadFile(sales, code, 1, SALES_FILE, "sales");
    expect(up.status, `tải file Sales cho nháp nguồn: ${JSON.stringify(up.json)}`).toBe(201);
    const extra = await uploadFile(sales, code, 1, DELETED_FILE, "sales");
    expect(extra.status, `tải file Sales sẽ bị xóa: ${JSON.stringify(extra.json)}`).toBe(201);
    const del = await deleteFile(sales, code, attachmentId(1, DELETED_FILE, "sales"));
    expect(del.status, `xóa mềm file Sales: ${JSON.stringify(del.json)}`).toBeLessThan(300);
    return code;
  };
  // Nguồn Q (qa_rnd_review) có 1 file Sales: dựng như createQaQuotation nhưng tải file khi còn là nháp.
  const qaRndP = async () => {
    const code = await createDraftFor(sales, customer, [qaSalesLine(1, LAYERS_1[0], `${RUN_TAG} CLN Q dòng 1 (${LAYERS_1[0]} lớp)`)]);
    codes.push(code);
    const up = await uploadFile(sales, code, 1, QA_SALES_FILE, "sales");
    expect(up.status, `tải file Sales cho nguồn Q: ${JSON.stringify(up.json)}`).toBe(201);
    const submitted = await submitViaApi(sales, code);
    expect(submitted.status, `submit ${code}: ${JSON.stringify(submitted.json)}`).toBe(200);
    return code;
  };
  const approvedP = async () => {
    const code = await createExecutorQuotation(customer, codes, `${RUN_TAG} CLN A`, LAYERS_A);
    await saveExecutorOk(
      executor,
      code,
      executorBody(2, [priced(1, 1000, { lineRemark: `${RUN_TAG} ghi chú EXEC 1` }), rejectLine(2, `${RUN_TAG} từ chối SKU 2`)]),
    );
    const up = await uploadFile(executor, code, 1, EXEC_FILE, "executor_consolidation");
    expect(up.status, `tải file EXECUTOR cho nguồn approved: ${JSON.stringify(up.json)}`).toBe(201);
    await completeExecutorOk(executor, code, "approved");
    return code;
  };
  const rejectedP = async () => {
    const code = await createExecutorQuotation(customer, codes, `${RUN_TAG} CLN R`, LAYERS_1);
    await saveExecutorOk(executor, code, executorBody(1, [rejectLine(1, `${RUN_TAG} từ chối`)]));
    await completeExecutorOk(executor, code, "rejected");
    return code;
  };
  const [draft, qa, approved, rejected] = await inPool([draftP, qaRndP, approvedP, rejectedP], 2, (f) => f());

  const before = {
    draft: await snapshotOf(draft!, 2),
    qa: await snapshotOf(qa!, 1),
    approved: await snapshotOf(approved!, 2),
    rejected: await snapshotOf(rejected!, 1),
  };
  expect((await readDetail(sales, qa!)).quotation.workflowStatus, "Q đã gửi").toBe("qa_rnd_review");
  expect((await readDetail(sales, approved!)).quotation.workflowStatus, "A approved").toBe("approved");
  expect((await readDetail(sales, rejected!)).quotation.workflowStatus, "R rejected").toBe("rejected");
  return { draft: draft!, qa: qa!, approved: approved!, rejected: rejected!, before };
});

type Step = "sales_draft" | "sales_submitted" | "qa_rnd" | "executor";
const clonePath = (code: string) => `/quotations/${code}/clone`;
const optionsPath = (code: string) => `/quotations/${code}/clone-options`;
/** File đang sống của báo giá (tab «File đính kèm»), dạng `dòng:section:tên file`, đã sắp xếp. */
async function filesOf(api: Session, code: string): Promise<string[]> {
  const res = await apiCall(api, "GET", `/quotations/${code}/attachments`);
  expect(res.status, `GET /quotations/${code}/attachments: ${JSON.stringify(res.json)}`).toBe(200);
  const list = (res.json as { attachments: { lineNumber: number; section: string; fileName: string }[] }).attachments;
  return list.map((a) => `${a.lineNumber}:${a.section}:${a.fileName}`).sort();
}
const track = (res: { status: number; json: unknown }) => {
  if (res.status === 201) leaked.push((res.json as { quotation: { code: string } }).quotation.code);
};
const callClone = async (api: Session, code: string, body: unknown = {}) => {
  const res = await apiCall(api, "POST", clonePath(code), body);
  track(res);
  return res;
};

/* ------------------------------------------------------------ kiểm dữ liệu bản sao */

const blank = (v: unknown) => v == null || String(v).trim() === "";

function expectQaEmpty(got: Awaited<ReturnType<typeof readQa>>, label: string) {
  expect.soft(blank(got.runBurstStandard), `${label} QA runBurstStandard trống`).toBe(true);
  expect.soft(blank(got.runCompressionStandard), `${label} QA runCompressionStandard trống`).toBe(true);
  expect.soft(blank(got.runQaNote), `${label} QA runQaNote trống`).toBe(true);
  const cellsFilled = (got.runPaperStructures ?? []).flatMap((s) => [...(s.paperTypes ?? []), ...(s.basisWeights ?? [])]).filter((c) => !blank(c));
  expect.soft(cellsFilled, `${label} QA không có ô giấy`).toEqual([]);
}

function expectRndEmpty(got: Awaited<ReturnType<typeof readRnd>>, label: string) {
  for (const k of RND_TEXT_KEYS) expect.soft(blank(got[k]), `${label} R&D ${k} trống`).toBe(true);
  for (const k of ["printingPlateCost", "dieCost"] as const) expect.soft(Number(got[k] ?? 0), `${label} R&D ${k} = 0/null`).toBe(0);
  for (const p of platesOf(got)) {
    expect.soft([p.colorSystem, p.formulaComposition, p.quota, p.trame, p.anilox].every(blank), `${label} bản in ${p.plateNo} rỗng`).toBe(true);
  }
}

type Reach = { qa: boolean; rnd: boolean; exec: boolean };
const REACH: Record<Step, Reach> = {
  sales_draft: { qa: false, rnd: false, exec: false },
  sales_submitted: { qa: false, rnd: false, exec: false },
  qa_rnd: { qa: true, rnd: true, exec: false },
  executor: { qa: true, rnd: true, exec: true },
};
/** Section có file đi theo từng bước (cộng dồn); QA không có file. */
const FILE_SECTIONS: Record<Step, string[]> = {
  sales_draft: ["sales"],
  sales_submitted: ["sales"],
  qa_rnd: ["sales", "rnd"],
  executor: ["sales", "rnd", "executor_consolidation"],
};
const RESULT: Record<Step, string> = {
  sales_draft: "draft",
  sales_submitted: "qa_rnd_review",
  qa_rnd: "executor_consolidation",
  executor: "approved",
};

/**
 * ADMIN clone `src` (nguồn `layers`) tới `step`, rồi kiểm mọi thứ quan sát được: header, dữ liệu từng khối theo bước
 * (cộng dồn), task + SLA, một sự kiện `clone`, revision, và `sourceKind` quyết định nguồn QA/R&D/EXECUTOR có dữ liệu không.
 */
async function adminCloneAndCheck(opts: {
  src: string;
  snap: Snap;
  layers: readonly number[];
  step: Step;
  expectedStatus: string;
  sourceHasQaRnd: boolean;
  exec?: "approved_mixed" | "rejected";
  /** File của nguồn thuộc các section của bước (chặn trường hợp nguồn không có file làm test rỗng nghĩa). */
  expectFiles?: string[];
}) {
  const { src, snap, layers, step, expectedStatus } = opts;
  const sales = session("sales");
  const admin = session("admin");
  const startedAt = Date.now();
  const res = await callClone(admin, src, { copyThroughStep: step });
  expect(res.status, JSON.stringify(res.json)).toBe(201);
  const body = res.json as { quotation: { code: string; workflowStatus: string; businessOutcome: string; salesOwnerUsername: string; createdBy?: string | null; clonedFromSnapshotId?: string | null; clonedFromCode?: string | null; customerId?: string | null; contactId?: string | null }; lineItems: { lineNumber: number }[] };
  const cloned = body.quotation.code;
  const q = body.quotation;

  expect.soft(cloned).not.toBe(src);
  expect.soft(q.workflowStatus, "status theo bước").toBe(expectedStatus);
  expect.soft(q.businessOutcome).toBe("not_updated");
  expect.soft(q.salesOwnerUsername, "chủ = Sales chủ nguồn, không phải ADMIN").toBe(snap.owner);
  expect.soft(q.createdBy ?? null, "createdBy = ADMIN").not.toBe(snap.owner);
  expect.soft(q.clonedFromCode, "clonedFromCode là mã nguồn").toBe(src);
  expect.soft(q.clonedFromSnapshotId, "có snapshot nguồn").toBeTruthy();
  // Nháp giữ id khách/liên hệ sống; bản sao đã rời nháp chỉ giữ snapshot (id sống rỗng, CHECK quotations_draft_live_pair_chk).
  if (expectedStatus === "draft") {
    expect.soft(q.customerId, "nháp có khách sống").toBeTruthy();
    expect.soft(q.contactId, "nháp có liên hệ sống").toBeTruthy();
  } else {
    expect.soft(q.customerId ?? null, "đã rời nháp: không id khách sống").toBeNull();
    expect.soft(q.contactId ?? null, "đã rời nháp: không id liên hệ sống").toBeNull();
  }
  expect.soft(body.lineItems.map((l) => l.lineNumber)).toEqual(Array.from({ length: snap.count }, (_, i) => i + 1));

  // Bản nháp chỉ Sales chủ đọc được; còn lại ADMIN đọc.
  const reader = expectedStatus === "draft" ? sales : admin;
  const landing = await readDetail(reader, cloned);
  expect.soft(landing.quotation.workflowStatus).toBe(expectedStatus);
  expect.soft(landing.quotation.clonedFromCode).toBe(src);

  // Dữ liệu Sales luôn có (giống nguồn); file Sales của dòng cũng đi theo (cùng tên).
  const strip = ({ attachments: _a, ...rest }: QuotationLineItemSales) => rest;
  const fileNames = (l: QuotationLineItemSales) => (l.attachments ?? []).map((a) => a.fileName).sort();
  for (let n = 1; n <= snap.count; n++) {
    const got = await lineSalesOf(sales, cloned, n);
    expect.soft(strip(got), `dòng ${n} dữ liệu Sales giống nguồn`).toEqual(strip(snap.lineSales[n - 1]!));
    expect.soft(fileNames(got), `dòng ${n} file Sales đi theo bản sao`).toEqual(fileNames(snap.lineSales[n - 1]!));
  }

  // File đính kèm đi theo bước: đúng các file của nguồn thuộc section của bước, và object S3 của bản sao có thật.
  const srcFiles = (await filesOf(admin, src)).filter((f) => FILE_SECTIONS[step].includes(f.split(":")[1]!));
  if (opts.expectFiles) expect.soft(srcFiles, "file của nguồn thuộc bước").toEqual(opts.expectFiles);
  expect.soft(await filesOf(expectedStatus === "draft" ? sales : admin, cloned), "file đi theo bước").toEqual(srcFiles);
  for (const f of srcFiles) {
    const [n, section, name] = f.split(":");
    const status = await objectStatus(expectedStatus === "draft" ? sales : admin, storageKey(cloned, Number(n), section!, name!));
    expect.soft(status, `object S3 của bản sao ${f}`).toBe(200);
  }

  // QA / R&D / EXECUTOR cộng dồn theo bước.
  const reach = REACH[step];
  for (let n = 1; n <= snap.count; n++) {
    const label = `${step} dòng ${n}`;
    const qa = await readQa(reader, cloned, n);
    const rnd = await readRnd(reader, cloned, n);
    const exec = await readExecutor(reader, cloned, n);
    if (reach.qa && opts.sourceHasQaRnd) expectQaStored(qa, fullQa(n, layers[n - 1]!), layers[n - 1]!);
    else expectQaEmpty(qa, label);
    if (reach.rnd && opts.sourceHasQaRnd) expectRndStored(rnd, fullRnd(n));
    else expectRndEmpty(rnd, label);
    if (reach.exec && opts.exec === "approved_mixed") {
      if (n === 1) {
        expect.soft(Number(exec.unitPrice), `${label} đơn giá`).toBe(1000);
        expect.soft(exec.lineRemark, `${label} ghi chú EXECUTOR`).toBe(`${RUN_TAG} ghi chú EXEC 1`);
        expect.soft(exec.rejected).toBe(false);
      } else {
        expect.soft(exec.rejected, `${label} bị từ chối`).toBe(true);
        expect.soft(exec.rejectionReason).toBe(`${RUN_TAG} từ chối SKU 2`);
      }
    } else if (reach.exec && opts.exec === "rejected") {
      expect.soft(exec.rejected, `${label} bị từ chối`).toBe(true);
      expect.soft(exec.rejectionReason).toBe(`${RUN_TAG} từ chối`);
    } else {
      expect.soft(exec.unitPrice ?? null, `${label} EXECUTOR chưa chép`).toBeNull();
      expect.soft(exec.rejected, `${label} EXECUTOR chưa chép`).toBe(false);
      expect.soft(blank(exec.lineRemark), `${label} lineRemark EXECUTOR không chép`).toBe(true);
    }
  }

  // Bản sao rời nháp: đúng một sự kiện `clone` (NULL → status), do ADMIN thực hiện. Bản sao còn là nháp: không có sự kiện
  // nào (bảng sự kiện append-only, nháp có sự kiện thì không xóa được); chưa có revision.
  const events = await eventsOf(reader, cloned);
  if (expectedStatus === "draft") {
    expect.soft(events, "nháp không có sự kiện").toEqual([]);
  } else {
    expect.soft(events.map((e) => [e.actionType, e.fromStatus ?? null, e.toStatus])).toEqual([["clone", null, expectedStatus]]);
    expect.soft(events[0]?.actorRole, "actor event = ADMIN").toBe("ADMIN");
  }
  expect.soft((await revisionsOf(reader, cloned)).length, "chưa có revision").toBe(0);

  // Task theo bước (đọc qua hộp việc đúng vai).
  const taskReader = { draft: sales, qa_rnd_review: session("qa"), executor_consolidation: session("executor"), approved: sales, rejected: sales }[expectedStatus]!;
  const tasks = await openTasksOf(taskReader, cloned);
  const want = { draft: "sales_draft", qa_rnd_review: "qa_rnd_review", executor_consolidation: "executor_consolidation", approved: "sales_closing", rejected: "sales_closing" }[expectedStatus]!;
  const mine = tasks.filter((t) => t.taskType === want);
  expect.soft(mine.length, `đúng 1 task ${want}`).toBe(1);
  const task = mine[0];
  if (want === "sales_draft") {
    expect.soft(task?.taskStatus).toBe("in_progress");
    expect.soft(task?.slaDeadlineAt ?? null, "nháp không có SLA").toBeNull();
  } else {
    expect.soft(task?.slaDeadlineAt, "SLA tính từ lúc clone").toBeTruthy();
    expect.soft(new Date(task?.slaStartedAt ?? 0).getTime(), "SLA bắt đầu từ lúc clone").toBeGreaterThan(startedAt - 120_000);
    if (want === "sales_closing") expect.soft(task?.slaDurationHours, "sales_closing 24h/2h").toBe(expectedStatus === "approved" ? 24 : 2);
  }
  return cloned;
}

/* ------------------------------------------------------------ Sales clone nháp */

test.describe("CLN-I1. Sales clone nháp của mình", () => {
  test.describe.configure({ mode: "serial" });
  let cloned = "";

  test("CLN-I1 Sales chủ clone nháp: 201, nháp mới của người gọi chỉ có dữ liệu Sales, QA/R&D/EXECUTOR rỗng, không có sự kiện", async () => {
    const { draft, before } = data();
    const sales = session("sales");
    const res = await callClone(sales, draft);
    expect(res.status, JSON.stringify(res.json)).toBe(201);
    const body = res.json as { quotation: { code: string; workflowStatus: string; businessOutcome: string; salesOwnerUsername: string; clonedFromSnapshotId?: string | null; clonedFromCode?: string | null; customerId?: string | null; contactId?: string | null }; lineItems: { lineNumber: number }[] };
    cloned = body.quotation.code;
    const q = body.quotation;
    expect.soft(cloned).not.toBe(draft);
    expect.soft(q.workflowStatus).toBe("draft");
    expect.soft(q.businessOutcome).toBe("not_updated");
    expect.soft(q.salesOwnerUsername).toBe(before.draft.owner);
    expect.soft(q.clonedFromCode, "hiện mã nguồn, không UUID").toBe(draft);
    expect.soft(q.clonedFromSnapshotId).toBeTruthy();
    expect.soft(q.customerId).toBe(before.draft.customerId);
    expect.soft(q.contactId).toBe(before.draft.contactId);
    expect.soft(body.lineItems.map((l) => l.lineNumber)).toEqual([1, 2]);

    const landing = await readDetail(sales, cloned);
    expect.soft(landing.quotation.workflowStatus).toBe("draft");
    expect.soft(landing.quotation.clonedFromCode).toBe(draft);

    const strip = ({ attachments: _a, ...rest }: QuotationLineItemSales) => rest;
    for (const n of [1, 2]) {
      const got = await lineSalesOf(sales, cloned, n);
      expect.soft(strip(got), `dòng ${n} dữ liệu Sales giống nguồn`).toEqual(strip(before.draft.lineSales[n - 1]!));
      expectQaEmpty(await readQa(sales, cloned, n), `dòng ${n}`);
      expectRndEmpty(await readRnd(sales, cloned, n), `dòng ${n}`);
      const exec = await readExecutor(sales, cloned, n);
      expect.soft(exec.unitPrice ?? null, `dòng ${n} EXECUTOR rỗng`).toBeNull();
    }
    expect.soft(await filesOf(sales, cloned), "file Sales đi theo bản nháp").toEqual([`1:sales:${SALES_FILE}`]);
    expect.soft(await objectStatus(sales, storageKey(cloned, 1, "sales", SALES_FILE)), "object S3 của bản sao có thật").toBe(200);
    const events = await eventsOf(sales, cloned);
    expect.soft(events, "bản sao nháp chưa có sự kiện (xóa nháp được)").toEqual([]);
    expect.soft((await openTasksOf(sales, cloned)).map((t) => `${t.taskType}:${t.taskStatus}`)).toEqual(["sales_draft:in_progress"]);
    expect.soft((await revisionsOf(sales, cloned)).length, "chưa có revision").toBe(0);
  });

  test("CLN-I2 sau clone nháp, nguồn nháp không đổi", async () => {
    expect(cloned, "CLN-I1 phải tạo bản sao trước").not.toBe("");
    const { draft, before } = data();
    const sales = session("sales");
    const detail = await readDetail(sales, draft);
    expect.soft(detail.quotation).toEqual(before.draft.header);
    expect.soft(detail.lineItems).toEqual(before.draft.lines);
    expect.soft(await eventsOf(sales, draft)).toEqual(before.draft.events);
    expect.soft(await revisionsOf(sales, draft)).toEqual(before.draft.revisions);
    expect.soft(await filesOf(sales, draft), "file nguồn không đổi").toEqual([`1:sales:${SALES_FILE}`]);
    expect.soft(await objectStatus(sales, storageKey(draft, 1, "sales", SALES_FILE)), "object S3 nguồn còn").toBe(200);
  });
});

/* ------------------------------------------------------------ chặn theo quyền / phạm vi */

test.describe("CLN-I3. Sales: chỉ nháp của mình, không gửi bước", () => {
  test("CLN-I3a Sales clone báo giá non-draft của chính mình → 403, không sinh bản sao", async () => {
    const { qa, approved } = data();
    const sales = session("sales");
    for (const [label, code] of [["qa_rnd_review", qa], ["approved", approved]] as const) {
      const res = await callClone(sales, code);
      expect.soft(res.status, `${label}: ${errorMessage(res.json)}`).toBe(403);
    }
  });

  test("CLN-I3b Sales gửi copyThroughStep khi clone nháp → 403, không sinh bản sao", async () => {
    const { draft } = data();
    const res = await callClone(session("sales"), draft, { copyThroughStep: "sales_draft" });
    expect(res.status, JSON.stringify(res.json)).toBe(403);
  });

  test("CLN-I3c Sales khác chủ clone nháp → 404; clone báo giá non-draft của Sales khác → 404", async () => {
    const { draft, qa } = data();
    const sales2 = sales2Session();
    for (const [label, code] of [["nháp", draft], ["non-draft", qa]] as const) {
      const res = await callClone(sales2, code);
      expect.soft(res.status, `${label}: ${errorMessage(res.json)}`).toBe(404);
    }
  });
});

test.describe("CLN-I4. ADMIN: nháp, thiếu/sai/chưa qua bước", () => {
  test("CLN-I4a ADMIN clone nháp (kể cả có copyThroughStep) → 404, không sinh bản sao", async () => {
    const { draft } = data();
    const admin = session("admin");
    for (const body of [{}, { copyThroughStep: "sales_draft" }]) {
      const res = await callClone(admin, draft, body);
      expect.soft(res.status, JSON.stringify(body)).toBe(404);
    }
  });

  test("CLN-I4c ADMIN chọn bước nguồn chưa qua (qa_rnd, executor trên nguồn mới gửi) → 409", async () => {
    const { qa } = data();
    const admin = session("admin");
    for (const step of ["qa_rnd", "executor"] as const) {
      const res = await callClone(admin, qa, { copyThroughStep: step });
      expect.soft(res.status, `${step}: ${errorMessage(res.json)}`).toBe(409);
    }
  });

});

test.describe("CLN-I5. Vai khác", () => {
  for (const role of NON_SALES_ROLES.filter((r) => r !== "admin")) {
    test(`CLN-I5 ${role.toUpperCase()}: clone non-draft → 403, clone nháp → 404`, async () => {
      const { qa, draft } = data();
      const api = session(role);
      const onNonDraft = await callClone(api, qa, { copyThroughStep: "sales_draft" });
      expect.soft(onNonDraft.status, `non-draft: ${errorMessage(onNonDraft.json)}`).toBe(403);
      const onDraft = await callClone(api, draft, {});
      expect.soft(onDraft.status, `nháp: ${errorMessage(onDraft.json)}`).toBe(404);
    });
  }

  test("CLN-I5 chưa đăng nhập → 401 (clone và clone-options)", async () => {
    const { qa } = data();
    expect.soft(await apiNoAuth("POST", clonePath(qa), {})).toBe(401);
    expect.soft(await apiNoAuth("GET", optionsPath(qa))).toBe(401);
  });
});

/* ------------------------------------------------------------ clone-options */

test.describe("CLN-I6. GET clone-options", () => {
  const stepsOf = (json: unknown) => (json as CloneOptionsResponse).steps.map((s) => [s.step, s.resultStatus]);

  test("CLN-I6a ADMIN: các bước nguồn đã qua theo thứ tự + status kết quả (mới gửi / approved / rejected)", async () => {
    const { qa, approved, rejected } = data();
    const admin = session("admin");
    const q = await apiCall(admin, "GET", optionsPath(qa));
    expect(q.status, JSON.stringify(q.json)).toBe(200);
    expect.soft(stepsOf(q.json), "nguồn mới gửi").toEqual([["sales_draft", "draft"], ["sales_submitted", "qa_rnd_review"]]);
    const a = await apiCall(admin, "GET", optionsPath(approved));
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    expect.soft(stepsOf(a.json), "nguồn approved").toEqual([["sales_draft", "draft"], ["sales_submitted", "qa_rnd_review"], ["qa_rnd", "executor_consolidation"], ["executor", "approved"]]);
    const r = await apiCall(admin, "GET", optionsPath(rejected));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect.soft(stepsOf(r.json), "nguồn rejected").toEqual([["sales_draft", "draft"], ["sales_submitted", "qa_rnd_review"], ["qa_rnd", "executor_consolidation"], ["executor", "rejected"]]);
  });

  test("CLN-I6b clone-options của nháp → 404 (ADMIN) ", async () => {
    const { draft } = data();
    const res = await apiCall(session("admin"), "GET", optionsPath(draft));
    expect(res.status, JSON.stringify(res.json)).toBe(404);
  });

  test("CLN-I6c vai khác ADMIN (kể cả Sales chủ) → 403; clone-options của mã không tồn tại (ADMIN) → 404", async () => {
    const { qa } = data();
    for (const role of ["sales", ...NON_SALES_ROLES.filter((r) => r !== "admin")] as const) {
      const res = await apiCall(session(role), "GET", optionsPath(qa));
      expect.soft(res.status, `${role}: ${errorMessage(res.json)}`).toBe(403);
    }
    const missing = await apiCall(session("admin"), "GET", optionsPath("QUO-000000-000-00"));
    expect.soft(missing.status).toBe(404);
  });
});

/* ------------------------------------------------------------ ADMIN clone từng bước */

test.describe("CLN-I7. ADMIN clone từng bước (cộng dồn)", () => {
  test("CLN-I7a nguồn approved → bước sales_draft: nháp, chỉ dữ liệu Sales, task sales_draft", async () => {
    const { approved, before } = data();
    await adminCloneAndCheck({ src: approved, snap: before.approved, layers: LAYERS_A, step: "sales_draft", expectedStatus: "draft", sourceHasQaRnd: true, expectFiles: [] });
  });

  test("CLN-I7b nguồn approved → bước sales_submitted: qa_rnd_review + task qa_rnd_review với SLA từ lúc clone, chưa có QA/R&D", async () => {
    const { approved, before } = data();
    await adminCloneAndCheck({ src: approved, snap: before.approved, layers: LAYERS_A, step: "sales_submitted", expectedStatus: "qa_rnd_review", sourceHasQaRnd: true, expectFiles: [] });
  });

  test("CLN-I7c nguồn approved → bước qa_rnd: executor_consolidation + QA, R&D, 7 bản in; chưa có EXECUTOR", async () => {
    const { approved, before } = data();
    await adminCloneAndCheck({ src: approved, snap: before.approved, layers: LAYERS_A, step: "qa_rnd", expectedStatus: "executor_consolidation", sourceHasQaRnd: true, expectFiles: ["1:rnd:rnd-1.pdf", "2:rnd:rnd-2.pdf"] });
  });

  test("CLN-I7d nguồn approved → bước executor: approved (SKU 1 có giá, SKU 2 bị từ chối) + task sales_closing 24h", async () => {
    const { approved, before } = data();
    await adminCloneAndCheck({ src: approved, snap: before.approved, layers: LAYERS_A, step: "executor", expectedStatus: "approved", sourceHasQaRnd: true, exec: "approved_mixed", expectFiles: [`1:executor_consolidation:${EXEC_FILE}`, "1:rnd:rnd-1.pdf", "2:rnd:rnd-2.pdf"] });
  });

  test("CLN-I7e nguồn rejected → bước executor: rejected (mọi SKU bị từ chối) + task sales_closing 2h", async () => {
    const { rejected, before } = data();
    await adminCloneAndCheck({ src: rejected, snap: before.rejected, layers: LAYERS_1, step: "executor", expectedStatus: "rejected", sourceHasQaRnd: true, exec: "rejected", expectFiles: ["1:rnd:rnd-1.pdf"] });
  });

  test("CLN-I7f nguồn mới gửi (qa_rnd_review) → bước sales_submitted: qa_rnd_review, QA/R&D rỗng như nguồn", async () => {
    const { qa, before } = data();
    await adminCloneAndCheck({ src: qa, snap: before.qa, layers: LAYERS_1, step: "sales_submitted", expectedStatus: "qa_rnd_review", sourceHasQaRnd: false, expectFiles: [`1:sales:${QA_SALES_FILE}`] });
  });
});

/* ------------------------------------------------------------ nguồn không đổi */

test.describe("CLN-I8. Sau mọi lần clone, nguồn không đổi", () => {
  // Chạy cuối file (cùng worker, thứ tự khai báo): header, dòng, lịch sử, revision, dữ liệu Sales của từng nguồn.
  test("CLN-I8 4 nguồn (nháp, mới gửi, approved, rejected) giống hệt trước khi clone", async () => {
    const { draft, qa, approved, rejected, before } = data();
    const sales = session("sales");
    for (const [label, code, snap] of [
      ["nháp", draft, before.draft],
      ["mới gửi", qa, before.qa],
      ["approved", approved, before.approved],
      ["rejected", rejected, before.rejected],
    ] as const) {
      const detail = await readDetail(sales, code);
      expect.soft(detail.quotation, `${label} header`).toEqual(snap.header);
      expect.soft(detail.lineItems, `${label} dòng`).toEqual(snap.lines);
      expect.soft(await eventsOf(sales, code), `${label} lịch sử`).toEqual(snap.events);
      expect.soft(await revisionsOf(sales, code), `${label} revision`).toEqual(snap.revisions);
      for (let n = 1; n <= snap.count; n++) expect.soft(await lineSalesOf(sales, code, n), `${label} dòng ${n} dữ liệu Sales`).toEqual(snap.lineSales[n - 1]);
    }
  });
});
