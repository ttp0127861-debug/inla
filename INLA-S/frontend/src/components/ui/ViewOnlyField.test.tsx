import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EditableOrViewField, ViewOnlyField } from "./ViewOnlyField";

describe("ViewOnlyField testId (SIT)", () => {
  afterEach(cleanup);

  it("không truyền testId → không có data-testid", () => {
    const { container } = render(<ViewOnlyField label="Bục" value="8" />);
    expect(container.querySelector("[data-testid]")).toBeNull();
  });

  it("truyền testId → gắn vào phần chữ hiển thị", () => {
    render(<ViewOnlyField label="Bục" value="8" testId="x" />);
    expect(screen.getByTestId("x")).toHaveTextContent("8");
  });

  it("EditableOrViewField: viewOnly gắn vào chữ, sửa gắn vào ô nhập", () => {
    const { rerender } = render(<EditableOrViewField viewOnly label="Bục" value="8" testId="x" />);
    expect(screen.getByTestId("x")).toHaveTextContent("8");
    rerender(<EditableOrViewField label="Bục" value="8" testId="x" onChange={() => {}} />);
    expect(screen.getByTestId("x")).toHaveValue("8");
  });
});
