import { expect, test } from "vitest";
import { bm02TestId } from "./bm02TestIds";

test("bm02TestId: duy nhất theo số dòng và tên trường", () => {
  expect(bm02TestId(1, "itemName")).toBe("bm02-1-itemName");
  expect(bm02TestId(12, "paperLayer3")).toBe("bm02-12-paperLayer3");
  expect(bm02TestId(1, "quantity")).not.toBe(bm02TestId(2, "quantity"));
});
