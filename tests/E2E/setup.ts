import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { createMockDashboardMetrics } from './mocks/dashboardMock';

// Polyfill window.matchMedia for responsive UI components
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

// Polyfill window.scrollTo
window.scrollTo = () => {};

// Polyfill SVGElement.prototype.getBBox for SVG rendering in JSDOM
if (typeof window.SVGElement !== 'undefined' && !window.SVGElement.prototype.getBBox) {
  window.SVGElement.prototype.getBBox = function () {
    return {
      x: 0,
      y: 0,
      width: 200,
      height: 200,
      top: 0,
      left: 0,
      right: 200,
      bottom: 200,
      toJSON: () => {}
    };
  };
}

// Polyfill ResizeObserver
if (typeof window.ResizeObserver === 'undefined') {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Setup standard mock fetch handler
const defaultMockMetrics = createMockDashboardMetrics();

beforeEach(() => {
  global.fetch = vi.fn().mockImplementation((url: RequestInfo | URL) => {
    const urlStr = url.toString();
    if (urlStr.includes('/api/v1/dashboard/metrics')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          isSuccess: true,
          success: true,
          data: defaultMockMetrics
        })
      } as Response);
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ isSuccess: true, data: {} })
    } as Response);
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});
