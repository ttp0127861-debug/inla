import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverStub as typeof ResizeObserver;

const defaultRect = {
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  bottom: 120,
  right: 1024,
  width: 1024,
  height: 120,
  toJSON: () => ({}),
};

Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
  return { ...defaultRect };
};

window.matchMedia = (query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

window.scrollBy = vi.fn();

afterEach(() => {
  vi.restoreAllMocks();
});