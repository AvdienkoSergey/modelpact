import { defineConfig } from "vitest/config";

// Node rather than jsdom: nothing here touches the DOM, and Node 22 has
// ReadableStream, DOMException and AbortSignal.any as globals. It is also the
// environment the server half of the adapter runs in.
export default defineConfig({
  test: {
    environment: "node",
    // Next to the code. The glob does not match `*.test-d.ts` (type-level
    // tests, checked by tsc, never run) or `src/testing/contract.ts` (a suite
    // that other test files call).
    include: ["src/**/*.test.ts"],
  },
});
