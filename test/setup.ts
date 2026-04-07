import { vi } from "vitest";

// Silence logs during tests
vi.mock("../src/log.js", () => ({
  log: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));
