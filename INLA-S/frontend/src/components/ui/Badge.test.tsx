import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Badge } from "./Badge";
import { WorkflowStatusBadge } from "./WorkflowStatusBadge";

describe("huy hiệu trạng thái", () => {
  it.each([
    ["Badge", <Badge key="badge">Trưởng phòng Kế hoạch</Badge>],
    ["WorkflowStatusBadge", <WorkflowStatusBadge key="workflow" status="rejected" />],
  ])("%s: nền cao theo chữ khi xuống dòng", (_name, element) => {
    const html = renderToStaticMarkup(element);
    expect(html).toContain("min-h-[26px]");
    expect(html).toContain("py-1");
    expect(html).not.toMatch(/(?<!min-)h-\[26px\]/);
  });
});
