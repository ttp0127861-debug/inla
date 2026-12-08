import { randomUUID } from "node:crypto";
import {
  test,
  expect,
  API_URL,
  apiCall,
  apiNoAuth,
  cleanupDrafts,
  contactsOf,
  createDraftViaApi,
  customersOf,
  draftBody,
  draftCount,
  nonDraftOf,
  readDraft,
  validDraftRefs,
  ATTACHMENTS_BUCKET,
} from "../lib/fixtures.ts";
import { RUN_TAG } from "../lib/app.ts";
import { inPool, rolePage } from "../lib/prepare.ts";

/**
 * H. Request bất thường gửi thẳng tới API (bỏ qua chặn của UI): token, body, tham chiếu khách,
 * vòng đời nháp, presign S3. Mỗi request lỗi không được tạo nháp và không trả 5xx.
 *
 * Mỗi test gom một nhóm request (`expect.soft` ghi nhãn từng request, một lần chạy báo đủ các request sai). Khách + liên hệ
 * hợp lệ tìm một lần mỗi file; gọi API qua phiên dùng lại theo role; nháp tạo trong test được xóa trong afterAll.
 */
const MB = 1024 * 1024;
const att = (fileName: string, mimeType: string, size: number) => ({ fileName, mimeType, size });

let refs: Awaited<ReturnType<typeof validDraftRefs>>;
const created: string[] = [];
test.beforeAll(async ({ browser }) => {
  refs = await validDraftRefs(await rolePage(browser, "sales"));
});
test.afterAll(async ({ browser }) => {
  await cleanupDrafts(browser, created);
});

test.describe("H. API bất thường (Sales)", () => {
  test.describe.configure({ timeout: 20_000 });

  test("H1 token: không token (Lưu nháp, sửa, xóa, đọc, presign) và token giả/hết hạn → 401", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = "QUO-000101-000-01";
    const calls: [string, string, unknown?][] = [
      ["POST", "/quotations", { lineItems: [] }],
      ["PUT", `/quotations/${code}`, { lineItems: [] }],
      ["DELETE", `/quotations/${code}`],
      ["GET", `/quotations/${code}`],
      ["GET", `/quotations/${code}/line-items/1/sales`],
      ["POST", "/storage/presign", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: `quotations/${code}/1/sales/a.png` }],
    ];
    for (const [method, path, body] of calls) {
      expect.soft(await apiNoAuth(page, method, path, body), `không token ${method} ${path}`).toBe(401);
    }
    const fakeToken = await page.evaluate(async (url) => {
      const fake = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4IiwiZXhwIjoxfQ.c2ln";
      return (await fetch(url, { headers: { authorization: `Bearer ${fake}` } })).status;
    }, `${API_URL}/quotations`);
    expect.soft(fakeToken, "token giả/hết hạn GET /quotations").toBe(401);
  });

  test("H3 body Lưu nháp sai → 400 VALIDATION_ERROR, không tạo nháp", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const ok = draftBody(refs);
    const line = (extra: Record<string, unknown>) => draftBody(refs, [{ lineNumber: 1, ...extra }]);
    const cases: [string, unknown][] = [
      ["body là mảng", []],
      ["body chuỗi", "x"],
      ["thiếu customerId", { ...ok, customerId: undefined }],
      ["customerId không phải uuid", { ...ok, customerId: "abc" }],
      ["thiếu contactId", { ...ok, contactId: undefined }],
      ["contactId không phải uuid", { ...ok, contactId: "123" }],
      ["thiếu lineItems", { ...ok, lineItems: undefined }],
      ["lineItems không phải mảng", { ...ok, lineItems: {} }],
      ["quá 200 dòng", draftBody(refs, Array.from({ length: 201 }, (_, i) => ({ lineNumber: i + 1 })))],
      ["dòng không phải object", draftBody(refs, ["x"])],
      ["lineNumber = 0", draftBody(refs, [{ lineNumber: 0 }])],
      ["lineNumber âm", draftBody(refs, [{ lineNumber: -1 }])],
      ["lineNumber chữ", draftBody(refs, [{ lineNumber: "abc" }])],
      ["lineNumber trùng", draftBody(refs, [{ lineNumber: 1 }, { lineNumber: 1 }])],
      ["includesSalesDetail không phải boolean", line({ includesSalesDetail: "yes" })],
      ["attachments không phải mảng", line({ attachments: {} })],
      ["6 file một dòng", line({ attachments: [1, 2, 3, 4, 5, 6].map((n) => att(`h${n}.png`, "image/png", 10)) })],
      ["trùng tên file", line({ attachments: [att("a.png", "image/png", 10), att("a.png", "image/png", 10)] })],
      ["size = 0", line({ attachments: [att("a.png", "image/png", 0)] })],
      ["size không nguyên", line({ attachments: [att("a.png", "image/png", 1.5)] })],
      ["size 50 MB + 1 byte", line({ attachments: [att("a.mp4", "video/mp4", 50 * MB + 1)] })],
      ["đuôi .gif", line({ attachments: [att("a.gif", "image/gif", 10)] })],
      ["đuôi .exe", line({ attachments: [att("a.exe", "application/octet-stream", 10)] })],
      ["đuôi và mime lệch (.png + pdf)", line({ attachments: [att("a.png", "application/pdf", 10)] })],
      ["thiếu mimeType", line({ attachments: [{ fileName: "a.png", size: 10 }] })],
      ["tên file có /", line({ attachments: [att("x/a.png", "image/png", 10)] })],
      ["tên file có ..", line({ attachments: [att("../a.png", "image/png", 10)] })],
      ["tên file rỗng", line({ attachments: [att("", "image/png", 10)] })],
      ["tên file có dấu cách (chưa chuẩn hóa)", line({ attachments: [att("a b.png", "image/png", 10)] })],
      ["tên file có --", line({ attachments: [att("a--b.png", "image/png", 10)] })],
      ["tên file bắt đầu bằng .", line({ attachments: [att(".png", "image/png", 10)] })],
      ["tên file dài hơn 120 ký tự", line({ attachments: [att(`${"a".repeat(117)}.png`, "image/png", 10)] })],
    ];
    const before = await draftCount(page);
    // Request độc lập, đều phải bị từ chối: gửi song song (tối đa 8 cùng lúc).
    const results = await inPool(cases, 8, ([, body]) => apiCall(page, "POST", "/quotations", body));
    cases.forEach(([label], i) => expect.soft(results[i]!.status, `${label}: ${JSON.stringify(results[i]!.json).slice(0, 200)}`).toBe(400));
    expect(await draftCount(page), "request lỗi không được tạo nháp").toBe(before);
  });

  // QUO-017: tối đa 200 dòng. 201 dòng bị chặn ở H3; đây là biên trên hợp lệ, cả tạo (POST) lẫn sửa (PUT).
  test("H3c @slow 200 dòng (mức tối đa QUO-017): POST 201 và PUT 200 dòng 200, đọc lại đủ 200 dòng đúng thứ tự", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const numbers = Array.from({ length: 200 }, (_, i) => i + 1);
    const lines = (tag: string) => numbers.map((n) => ({ lineNumber: n, itemName: `${RUN_TAG} ${tag}-${n}` }));
    const code = await createDraftViaApi(page, draftBody(refs, lines("H3c")));
    created.push(code);
    const first = await readDraft(page, code);
    expect(first.lineItems.map((l) => l.lineNumber), "POST lưu đủ 200 dòng").toEqual(numbers);
    expect(first.lineItems.map((l) => l.itemName)).toEqual(lines("H3c").map((l) => l.itemName));

    const put = await apiCall(page, "PUT", `/quotations/${code}`, draftBody(refs, lines("H3c-put")));
    expect(put.status, `PUT 200 dòng ${JSON.stringify(put.json).slice(0, 200)}`).toBe(200);
    const second = await readDraft(page, code);
    expect(second.lineItems.map((l) => l.lineNumber), "PUT giữ đủ 200 dòng").toEqual(numbers);
    expect(second.lineItems.map((l) => l.itemName)).toEqual(lines("H3c-put").map((l) => l.itemName));
  });

  test("H3b giá trị sai rule vẫn lưu nháp 201 và được giữ (salesLineNote > 4000, itemName > 500 ký tự)", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    // Ghi chú Sales chỉ có theo dòng (salesLineNote); header chu kỳ đã bỏ theo quyết định khách hàng (migration 049).
    const salesLineNote = "x".repeat(4001);
    const itemName = "y".repeat(501);
    const code = await createDraftViaApi(page, draftBody(refs, [{ lineNumber: 1, itemName, salesLineNote }]));
    created.push(code);
    const detail = (await readDraft(page, code)) as unknown as { lineItems: { itemName?: string }[] };
    expect(detail.lineItems[0].itemName).toBe(itemName);
    const sales = await apiCall(page, "GET", `/quotations/${code}/line-items/1/sales`);
    expect(sales.status, "GET line-items/1/sales").toBe(200);
    expect((sales.json as { salesLineNote?: string | null }).salesLineNote).toBe(salesLineNote);
  });

  test("H4 tham chiếu khách sai → 400, không tạo nháp: khách không tồn tại, khách không thuộc Sales, liên hệ của khách khác, liên hệ không tồn tại", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const mine = await customersOf(page, "pageSize=100");
    const cases: [string, Record<string, unknown>][] = [
      ["khách không tồn tại", draftBody({ customerId: randomUUID(), contactId: refs.contactId })],
      ["liên hệ không tồn tại", draftBody({ customerId: refs.customerId, contactId: randomUUID() })],
    ];
    const otherOfMine = mine.find((c) => c.id !== refs.customerId);
    if (otherOfMine) {
      const contact = (await contactsOf(page, otherOfMine.code))[0];
      if (contact) cases.push(["liên hệ thuộc khách khác", draftBody({ customerId: refs.customerId, contactId: contact.id })]);
    }
    {
      const admin = await rolePage(browser, "admin");
      const all = await customersOf(admin, "status=1&hasPrimaryContact=true&pageSize=100");
      const foreign = all.find((c) => !mine.some((m) => m.id === c.id));
      if (foreign) {
        const contact = (await contactsOf(admin, foreign.code)).find((x) => x.status === 1);
        if (contact) cases.push(["khách không thuộc Sales", draftBody({ customerId: foreign.id, contactId: contact.id })]);
      } else {
        test.info().annotations.push({ type: "note", description: "Dev không có khách nào ngoài khách của test.sales: bỏ case khách không thuộc Sales." });
      }
    }
    const before = await draftCount(page);
    for (const [label, body] of cases) {
      const res = await apiCall(page, "POST", "/quotations", body);
      expect.soft(res.status, `${label}: ${JSON.stringify(res.json).slice(0, 200)}`).toBe(400);
    }
    expect(await draftCount(page)).toBe(before);
  });

  test("H5 mã báo giá: 400 khi sai định dạng, 404 khi không có, 409 khi sửa/xóa báo giá đã gửi (không còn là nháp)", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    for (const bad of ["abc", "QUO-1", "BG-2024-0001", "QUO-260101-001-1"]) {
      expect.soft((await apiCall(page, "GET", `/quotations/${encodeURIComponent(bad)}`)).status, `GET ${bad}`).toBe(400);
      expect.soft((await apiCall(page, "PUT", `/quotations/${encodeURIComponent(bad)}`, draftBody(refs))).status, `PUT ${bad}`).toBe(400);
      expect.soft((await apiCall(page, "DELETE", `/quotations/${encodeURIComponent(bad)}`)).status, `DELETE ${bad}`).toBe(400);
    }
    const missing = "QUO-000101-000-99";
    expect((await apiCall(page, "GET", `/quotations/${missing}`)).status).toBe(404);
    expect((await apiCall(page, "PUT", `/quotations/${missing}`, draftBody(refs))).status).toBe(404);
    expect((await apiCall(page, "DELETE", `/quotations/${missing}`)).status).toBe(404);
    expect((await apiCall(page, "GET", `/quotations/${missing}/line-items/1/sales`)).status).toBe(404);
    const sent = await nonDraftOf(page);
    expect.soft((await apiCall(page, "PUT", `/quotations/${sent}`, draftBody(refs))).status, `PUT báo giá đã gửi ${sent}`).toBe(409);
    expect.soft((await apiCall(page, "DELETE", `/quotations/${sent}`)).status, `DELETE báo giá đã gửi ${sent}`).toBe(409);
  });

  test("H6 vòng đời: nháp đã xóa thì xóa lại, sửa, đọc → 404; PUT body sai trên nháp thật → 400 và nháp không đổi", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = await createDraftViaApi(page, draftBody(refs, [{ lineNumber: 1, itemName: `${RUN_TAG} H6` }]));
    created.push(code);

    const bad = await apiCall(page, "PUT", `/quotations/${code}`, draftBody(refs, [{ lineNumber: 1 }, { lineNumber: 1 }]));
    expect(bad.status).toBe(400);
    const lineMissing = await apiCall(page, "GET", `/quotations/${code}/line-items/2/sales`);
    expect(lineMissing.status, "dòng không tồn tại → 404").toBe(404);
    expect(JSON.stringify((await apiCall(page, "GET", `/quotations/${code}`)).json)).toContain(`${RUN_TAG} H6`);

    expect((await apiCall(page, "DELETE", `/quotations/${code}`)).status).toBe(204);
    created.splice(created.indexOf(code), 1);
    expect((await apiCall(page, "DELETE", `/quotations/${code}`)).status, "xóa lần 2").toBe(404);
    expect((await apiCall(page, "PUT", `/quotations/${code}`, draftBody(refs))).status, "sửa nháp đã xóa").toBe(404);
    expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(404);
  });

  test("H8 presign sai → 400: action, bucket, key ngoài prefix, key traversal, key bắt đầu /, thiếu/sai contentLength", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const key = "quotations/QUO-000101-000-01/1/sales/a.png";
    const cases: [string, Record<string, unknown>][] = [
      ["action lạ", { action: "list", bucket: ATTACHMENTS_BUCKET, objectKey: key }],
      ["thiếu action", { bucket: ATTACHMENTS_BUCKET, objectKey: key }],
      ["bucket khác", { action: "get", bucket: "some-other-bucket", objectKey: key }],
      ["key ngoài prefix", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: "customers/a.png" }],
      ["key traversal", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: "quotations/../secret.txt" }],
      ["key bắt đầu /", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: "/quotations/a.png" }],
      ["key có \\", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: "quotations\\a.png" }],
      ["put thiếu contentLength", { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey: key, contentType: "image/png" }],
      ["put contentLength 0", { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey: key, contentType: "image/png", contentLength: 0 }],
      ["put contentLength âm", { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey: key, contentType: "image/png", contentLength: -5 }],
      ["put thiếu contentType", { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey: key, contentLength: 10 }],
    ];
    // Request độc lập, đều bị từ chối: gửi song song.
    const statuses = await Promise.all(cases.map(([, body]) => apiCall(page, "POST", "/storage/presign", body)));
    cases.forEach(([label], i) => expect.soft(statuses[i]!.status, label).toBe(400));
  });

  test("H9 S3 từ chối upload khác dung lượng đã ký, và URL PUT không dùng được cho key khác", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = await createDraftViaApi(page, draftBody(refs, [{ lineNumber: 1, attachments: [att("h9.png", "image/png", 10)] }]));
    created.push(code);
    const key = `quotations/${code}/1/sales/h9.png`;
    const presigned = await apiCall(page, "POST", "/storage/presign", { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey: key, contentType: "image/png", contentLength: 10 });
    expect(presigned.status).toBe(200);
    const url = (presigned.json as { url: string }).url;
    const results = await page.evaluate(async (u) => {
      const put = async (target: string, size: number) =>
        (await fetch(target, { method: "PUT", headers: { "content-type": "image/png" }, body: new Uint8Array(size) })).status;
      const otherKey = u.replace("/h9.png", "/khac.png");
      return { bigger: await put(u, 20), otherKey: await put(otherKey, 10) };
    }, url);
    expect(results.bigger, "upload 20 byte với URL ký 10 byte").toBeGreaterThanOrEqual(400);
    expect(results.otherKey, "dùng URL cho key khác").toBe(403);
  });
});
