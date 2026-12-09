import { test, expect, prepared, useSitCustomer } from "../../lib/test.ts";
import { session } from "../../lib/client.ts";
import { createDraftFor, eventsOf, qaRndInboxTasksOf, readDetail, revisionsOf, RUN_TAG, submittableLine, submitViaApi } from "../../lib/data.ts";

/** SS-I. Song song và idempotency. Case UI hai tab (SS-I2) ở bộ SIT. */
const sit = useSitCustomer();
const draft = prepared(async (codes) => {
  const I1 = await createDraftFor(session("sales"), sit(), [submittableLine(1, `${RUN_TAG} I1`)]);
  codes.push(I1);
  return { I1 };
});

test.describe("SS-I. Song song", () => {
  test("SS-I1 hai submit song song: một 200, một 409; đúng 1 task chung và 1 revision", async () => {
    const api = session("sales");
    const code = draft().I1;
    // Hai lệnh bắn cùng lúc.
    const statuses = (await Promise.all([submitViaApi(api, code), submitViaApi(api, code)])).map((r) => r.status);
    expect([...statuses].sort()).toEqual([200, 409]);
    // Sau khi cả hai lệnh xong: đọc độc lập (không dựa vào response của lệnh thắng) để thấy lệnh thua không để lại gì.
    expect((await readDetail(api, code)).quotation.workflowStatus).toBe("qa_rnd_review");
    expect((await qaRndInboxTasksOf(api, code)).map((t) => t.taskType).sort()).toEqual(["qa_rnd_review"]);
    expect(await revisionsOf(api, code)).toHaveLength(1);
    expect((await eventsOf(api, code)).filter((e) => e.actionType === "submit")).toHaveLength(1);
  });
});
