import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ byProduct: vi.fn(), byCustomer: vi.fn() }));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  similarByProduct: state.byProduct,
  similarByCustomer: state.byCustomer,
}));
vi.mock("./QuotePages", () => ({ QuoteListPage: () => null, QuoteRequestPage: () => null }));
vi.mock("./QuotationLayout", () => ({ QuotationLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ status: "authenticated", user: null }) }));
vi.mock("../../lib/quotationAccess", () => ({ quotationListLinkTo: (code: string) => `/quotations/${code}` }));

import { SimilarCustomerPage, SimilarProductPage } from "./QuoteFlows";

const A = "QUO-261201-963-001";
const B = "QUO-261201-963-002";

function row(code: string) {
  return { id: code, code, customerName: `KH ${code}`, businessOutcome: null };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPage(source = A) {
  return render(
    <MemoryRouter initialEntries={[`/similar?source=${source}`]}>
      <Link to={`/similar?source=${B}`}>đổi nguồn</Link>
      <SimilarCustomerPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SimilarList", () => {
  it("hiện skeleton khi đang tải", async () => {
    state.byCustomer.mockReturnValue(new Promise(() => {}));
    const { container } = renderPage();
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(screen.queryByText("Không có báo giá tương tự")).toBeNull();
  });

  it("hiện trạng thái rỗng khi không có kết quả", async () => {
    state.byCustomer.mockResolvedValue({ quotations: [] });
    const { container } = renderPage();
    await waitFor(() => expect(screen.getByText("Không có báo giá tương tự")).toBeTruthy());
    expect(container.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("hiện danh sách khi có kết quả (theo sản phẩm)", async () => {
    state.byProduct.mockResolvedValue({ quotations: [row(B)] });
    render(
      <MemoryRouter initialEntries={[`/similar?source=${A}`]}>
        <SimilarProductPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText(B)).toBeTruthy());
    expect(screen.queryByText("Không có báo giá tương tự")).toBeNull();
  });

  it("hiện lỗi và không hiện trạng thái rỗng khi API lỗi", async () => {
    state.byCustomer.mockRejectedValue(new Error("network"));
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector("p.text-\\[\\#b91c1c\\]")).toBeTruthy());
    expect(screen.queryByText("Không có báo giá tương tự")).toBeNull();
    expect(container.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("đổi source xóa dữ liệu/lỗi cũ và bỏ qua kết quả của lần gọi cũ", async () => {
    type R = { quotations: ReturnType<typeof row>[] };
    const stale = deferred<R>();
    const fresh = deferred<R>();
    state.byCustomer.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise);
    const { container } = renderPage();
    fireEvent.click(screen.getByText("đổi nguồn"));
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();

    await act(async () => {
      stale.resolve({ quotations: [row("QUO-261201-963-009")] });
      await stale.promise;
    });
    expect(screen.queryByText("QUO-261201-963-009")).toBeNull();
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();

    await act(async () => {
      fresh.resolve({ quotations: [] });
      await fresh.promise;
    });
    expect(screen.getByText("Không có báo giá tương tự")).toBeTruthy();
  });

  it("đổi source sau khi lỗi thì lỗi cũ biến mất", async () => {
    const next = deferred<{ quotations: ReturnType<typeof row>[] }>();
    state.byCustomer.mockRejectedValueOnce(new Error("network")).mockReturnValueOnce(next.promise);
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector("p.text-\\[\\#b91c1c\\]")).toBeTruthy());
    fireEvent.click(screen.getByText("đổi nguồn"));
    expect(container.querySelector("p.text-\\[\\#b91c1c\\]")).toBeNull();
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();
  });

  it("kết quả của lần gọi cũ không ghi đè khi unmount", async () => {
    const d = deferred<{ quotations: ReturnType<typeof row>[] }>();
    state.byCustomer.mockReturnValue(d.promise);
    const { unmount } = renderPage();
    unmount();
    await act(async () => {
      d.resolve({ quotations: [row(B)] });
      await d.promise;
    });
    expect(screen.queryByText(B)).toBeNull();
  });
});
