import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { QuoteResubmitPage } from "./QuoteFlows";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

describe("QuoteResubmitPage (đường dẫn cũ)", () => {
  afterEach(cleanup);

  it.each([
    ["?source=QUO-261201-963-001", "/quotations/QUO-261201-963-001/closing"],
    ["", "/quotations"],
    ["?source=sai", "/quotations"],
  ])("«%s» chuyển tới %s", (query, path) => {
    render(
      <MemoryRouter initialEntries={[`/quotations/resubmit${query}`]}>
        <Routes>
          <Route path="/quotations/resubmit" element={<QuoteResubmitPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("where").textContent).toBe(path);
  });
});
